-- Add cash handover register to the existing admin-only Petty Cash Tracker.
create table if not exists public.petty_cash_handovers (
  id uuid primary key default gen_random_uuid(),
  handover_date date not null,
  handed_to text not null check (length(trim(handed_to)) > 0),
  purpose text not null check (length(trim(purpose)) > 0),
  amount numeric(12,2) not null check (amount > 0),
  remarks text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists petty_cash_handovers_date_idx
  on public.petty_cash_handovers(handover_date desc);

alter table public.petty_cash_handovers enable row level security;

drop policy if exists petty_cash_handovers_admin_all on public.petty_cash_handovers;
create policy petty_cash_handovers_admin_all on public.petty_cash_handovers
  for all to authenticated
  using (public.current_app_role() = 'admin')
  with check (public.current_app_role() = 'admin');

grant select, insert, update, delete on public.petty_cash_handovers to authenticated;
