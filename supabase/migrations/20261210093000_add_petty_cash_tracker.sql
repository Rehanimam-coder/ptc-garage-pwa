-- Petty Cash Tracker: office cash received and individual bill-based expenses.
create table if not exists public.petty_cash_receipts (
  id uuid primary key default gen_random_uuid(),
  received_date date not null,
  received_from text,
  amount numeric(12,2) not null check (amount > 0),
  remarks text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.petty_cash_expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null,
  description text not null check (length(trim(description)) > 0),
  remark text,
  amount numeric(12,2) not null check (amount > 0),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists petty_cash_receipts_date_idx on public.petty_cash_receipts(received_date desc);
create index if not exists petty_cash_expenses_date_idx on public.petty_cash_expenses(expense_date desc);

alter table public.petty_cash_receipts enable row level security;
alter table public.petty_cash_expenses enable row level security;

drop policy if exists petty_cash_receipts_admin_all on public.petty_cash_receipts;
create policy petty_cash_receipts_admin_all on public.petty_cash_receipts
  for all to authenticated
  using (public.current_app_role() = 'admin')
  with check (public.current_app_role() = 'admin');

drop policy if exists petty_cash_expenses_admin_all on public.petty_cash_expenses;
create policy petty_cash_expenses_admin_all on public.petty_cash_expenses
  for all to authenticated
  using (public.current_app_role() = 'admin')
  with check (public.current_app_role() = 'admin');

grant select, insert, update, delete on public.petty_cash_receipts, public.petty_cash_expenses to authenticated;
