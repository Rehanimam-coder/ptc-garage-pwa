drop policy if exists ump_maintenance_history_delete on public.maintenance_history;

create policy ump_maintenance_history_delete
  on public.maintenance_history
  as restrictive
  for delete to authenticated
  using (
    public.user_has_module_permission('maintenance-history', 'delete')
    or (
      public.current_app_role() = 'supervisor'
      and source_sheet = 'Daily Maintenance'
      and source_file = 'PTC Garage App - Employee Maintenance Sync'
      and created_by = auth.uid()
    )
  );

drop policy if exists maintenance_history_supervisor_sync_delete on public.maintenance_history;
create policy maintenance_history_supervisor_sync_delete
  on public.maintenance_history
  for delete to authenticated
  using (
    public.current_app_role() = 'supervisor'
    and site_id = public.current_app_site_id()
    and source_sheet = 'Daily Maintenance'
    and source_file = 'PTC Garage App - Employee Maintenance Sync'
    and created_by = auth.uid()
  );