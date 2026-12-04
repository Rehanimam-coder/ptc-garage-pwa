-- Preserve source values from imported breakdown history and make deletes admin-only.
alter table public.breakdown_jobs drop constraint if exists breakdown_jobs_problem_category_check;
alter table public.breakdown_jobs add constraint breakdown_jobs_problem_category_check
  check (problem_category is null or problem_category = any (array['Breakdown','Minor Fault','Completed']::text[]));

-- Replace broad ALL policies so non-admin users retain insert/update but cannot delete.
drop policy if exists general_store_items_write on public.general_store_items;
create policy general_store_items_insert on public.general_store_items for insert to authenticated
  with check ((current_app_role() = any (array['admin','storekeeper'])) or (current_app_role()='supervisor' and site_id=current_app_site_id()));
create policy general_store_items_update on public.general_store_items for update to authenticated
  using ((current_app_role() = any (array['admin','storekeeper'])) or (current_app_role()='supervisor' and site_id=current_app_site_id()))
  with check ((current_app_role() = any (array['admin','storekeeper'])) or (current_app_role()='supervisor' and site_id=current_app_site_id()));

drop policy if exists preventive_maintenance_write on public.preventive_maintenance;
create policy preventive_maintenance_insert on public.preventive_maintenance for insert to authenticated
  with check (current_app_role()='admin' or (current_app_role()='supervisor' and site_id=current_app_site_id()));
create policy preventive_maintenance_update on public.preventive_maintenance for update to authenticated
  using (current_app_role()='admin' or (current_app_role()='supervisor' and site_id=current_app_site_id()))
  with check (current_app_role()='admin' or (current_app_role()='supervisor' and site_id=current_app_site_id()));

drop policy if exists ptc_assets_write on public.ptc_assets;
create policy ptc_assets_insert on public.ptc_assets for insert to authenticated
  with check (current_app_role()='admin' or (current_app_role()='supervisor' and site_id=current_app_site_id()));
create policy ptc_assets_update on public.ptc_assets for update to authenticated
  using (current_app_role()='admin' or (current_app_role()='supervisor' and site_id=current_app_site_id()))
  with check (current_app_role()='admin' or (current_app_role()='supervisor' and site_id=current_app_site_id()));

drop policy if exists tasks_projects_write on public.tasks_projects;
create policy tasks_projects_insert on public.tasks_projects for insert to authenticated
  with check (current_app_role()='admin' or created_by=auth.uid() or (current_app_role()='supervisor' and site_id=current_app_site_id()));
create policy tasks_projects_update on public.tasks_projects for update to authenticated
  using (current_app_role()='admin' or created_by=auth.uid() or (current_app_role()='supervisor' and site_id=current_app_site_id()))
  with check (current_app_role()='admin' or created_by=auth.uid() or (current_app_role()='supervisor' and site_id=current_app_site_id()));

create policy preventive_maintenance_admin_delete on public.preventive_maintenance for delete to authenticated using (current_app_role()='admin');
create policy ptc_assets_admin_delete on public.ptc_assets for delete to authenticated using (current_app_role()='admin');
create policy general_store_items_admin_delete on public.general_store_items for delete to authenticated using (current_app_role()='admin');
create policy tasks_projects_admin_delete on public.tasks_projects for delete to authenticated using (current_app_role()='admin');
create policy general_store_item_history_admin_delete on public.general_store_item_history for delete to authenticated using (current_app_role()='admin');
create policy vehicle_status_history_admin_delete on public.vehicle_status_history for delete to authenticated using (current_app_role()='admin');
