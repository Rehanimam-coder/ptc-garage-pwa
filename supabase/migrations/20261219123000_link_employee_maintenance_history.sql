-- Link employee work records to their single Daily Maintenance history entry.
alter table public.employee_maintenance_updates
  add column if not exists maintenance_history_id uuid
  references public.maintenance_history(id) on delete cascade;

alter table public.employee_maintenance_updates
  alter column start_time drop not null,
  alter column end_time drop not null,
  alter column duration_minutes drop not null;

alter table public.employee_maintenance_updates
  add constraint employee_maintenance_updates_history_employee_key
  unique (maintenance_history_id, employee_id);

create index if not exists employee_maintenance_updates_history_id_idx
  on public.employee_maintenance_updates (maintenance_history_id);

drop policy if exists employee_maintenance_updates_admin_insert on public.employee_maintenance_updates;
create policy employee_maintenance_updates_admin_insert
  on public.employee_maintenance_updates
  for insert to authenticated
  with check (
    current_app_role() = 'admin'
    and created_by = auth.uid()
  );
