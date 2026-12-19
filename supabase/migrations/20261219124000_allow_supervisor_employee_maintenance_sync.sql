drop policy if exists ump_maintenance_history_insert on public.maintenance_history;

create policy ump_maintenance_history_insert
  on public.maintenance_history
  as restrictive
  for insert to authenticated
  with check (
    public.user_has_module_permission('general-maintenance', 'add')
    or public.user_has_module_permission('maintenance-history', 'add')
    or (
      public.current_app_role() = 'supervisor'
      and source_sheet = 'Daily Maintenance'
      and source_file = 'PTC Garage App - Employee Maintenance Sync'
    )
  );