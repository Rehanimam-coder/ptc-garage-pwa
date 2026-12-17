-- Tyre Management: invoice-wise tyre receipt and post-fitting serial tracking.
create table if not exists public.tyre_invoices (
  id uuid primary key default gen_random_uuid(),
  supplier_company text not null,
  invoice_number text not null,
  invoice_date date not null,
  received_date date not null,
  remarks text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (supplier_company, invoice_number)
);

create table if not exists public.tyre_invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.tyre_invoices(id) on delete cascade,
  brand text not null,
  tyre_type text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12,2) check (unit_price is null or unit_price >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.tyre_fittings (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.tyre_invoices(id) on delete cascade,
  invoice_item_id uuid not null references public.tyre_invoice_items(id) on delete cascade,
  tyre_serial_number text not null,
  ptc_id text not null,
  site_id uuid not null references public.sites(id),
  fitting_date date not null,
  remarks text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tyre_serial_number),
  constraint tyre_fittings_invoice_item_match check (invoice_id is not null)
);

create index if not exists tyre_invoices_date_idx on public.tyre_invoices(invoice_date desc);
create index if not exists tyre_invoice_items_invoice_idx on public.tyre_invoice_items(invoice_id);
create index if not exists tyre_fittings_invoice_idx on public.tyre_fittings(invoice_id, fitting_date desc);
create index if not exists tyre_fittings_ptc_idx on public.tyre_fittings(ptc_id, fitting_date desc);

alter table public.tyre_invoices enable row level security;
alter table public.tyre_invoice_items enable row level security;
alter table public.tyre_fittings enable row level security;

drop policy if exists tyre_invoices_admin_all on public.tyre_invoices;
create policy tyre_invoices_admin_all on public.tyre_invoices for all to authenticated
  using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');
drop policy if exists tyre_items_admin_all on public.tyre_invoice_items;
create policy tyre_items_admin_all on public.tyre_invoice_items for all to authenticated
  using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');
drop policy if exists tyre_fittings_admin_all on public.tyre_fittings;
create policy tyre_fittings_admin_all on public.tyre_fittings for all to authenticated
  using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');

create or replace function public.validate_tyre_fitting()
returns trigger language plpgsql set search_path = public as $$
declare
  item_invoice_id uuid;
  item_quantity integer;
  current_fitted integer;
begin
  select invoice_id, quantity into item_invoice_id, item_quantity
  from public.tyre_invoice_items where id = new.invoice_item_id;
  if item_invoice_id is null or item_invoice_id <> new.invoice_id then
    raise exception 'Selected tyre item does not belong to this invoice.';
  end if;
  select count(*) into current_fitted from public.tyre_fittings
  where invoice_item_id = new.invoice_item_id and id <> coalesce(new.id, gen_random_uuid());
  if current_fitted >= item_quantity then
    raise exception 'All tyres for this invoice item have already been fitted.';
  end if;
  return new;
end;
$$;
drop trigger if exists tyre_fitting_validate_before_write on public.tyre_fittings;
create trigger tyre_fitting_validate_before_write
before insert or update on public.tyre_fittings
for each row execute function public.validate_tyre_fitting();
