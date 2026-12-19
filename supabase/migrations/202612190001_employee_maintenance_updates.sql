create table if not exists public.employee_maintenance_updates (
  id uuid primary key default gen_random_uuid(),
  maintenance_date date not null,
  employee_id uuid references public.employee_directory(id) on delete set null,
  employee_name text not null,
  employee_code text,
  ptc_id text not null,
  vehicle_name text,
  site_id uuid not null references public.sites(id),
  work_description text not null,
  start_time time not null,
  end_time time not null,
  duration_minutes integer not null check (duration_minutes >= 0),
  supervisor_user_id uuid not null references auth.users(id),
  supervisor_name text not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists employee_maintenance_updates_date_idx
  on public.employee_maintenance_updates (maintenance_date desc);
create index if not exists employee_maintenance_updates_site_idx
  on public.employee_maintenance_updates (site_id, maintenance_date desc);
create index if not exists employee_maintenance_updates_employee_idx
  on public.employee_maintenance_updates (employee_id, maintenance_date desc);
create index if not exists employee_maintenance_updates_supervisor_idx
  on public.employee_maintenance_updates (supervisor_user_id, maintenance_date desc);

alter table public.employee_maintenance_updates enable row level security;

drop policy if exists employee_maintenance_updates_select on public.employee_maintenance_updates;
create policy employee_maintenance_updates_select
  on public.employee_maintenance_updates for select to authenticated
  using (
    current_app_role() = 'admin'
    or (current_app_role() = 'supervisor' and site_id = current_app_site_id() and supervisor_user_id = auth.uid())
  );

drop policy if exists employee_maintenance_updates_supervisor_insert on public.employee_maintenance_updates;
create policy employee_maintenance_updates_supervisor_insert
  on public.employee_maintenance_updates for insert to authenticated
  with check (
    current_app_role() = 'supervisor'
    and site_id = current_app_site_id()
    and supervisor_user_id = auth.uid()
    and created_by = auth.uid()
  );

drop policy if exists employee_maintenance_updates_admin_update on public.employee_maintenance_updates;
create policy employee_maintenance_updates_admin_update
  on public.employee_maintenance_updates for update to authenticated
  using (current_app_role() = 'admin')
  with check (current_app_role() = 'admin');

drop policy if exists employee_maintenance_updates_admin_delete on public.employee_maintenance_updates;
create policy employee_maintenance_updates_admin_delete
  on public.employee_maintenance_updates for delete to authenticated
  using (current_app_role() = 'admin');

grant select, insert, update, delete on public.employee_maintenance_updates to authenticated;
