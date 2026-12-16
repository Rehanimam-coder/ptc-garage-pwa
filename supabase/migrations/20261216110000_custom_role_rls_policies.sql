-- Custom roles remain non-privileged until Admin grants explicit per-user module actions.
-- A null profile.site_id means the Admin intentionally assigned an all-sites workspace;
-- a non-null site_id limits the custom account to that site.
create or replace function public.current_app_is_custom_role()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles p
    where p.user_id = (select auth.uid())
      and p.is_active = true
      and p.role not in ('admin', 'supervisor', 'manager', 'project_manager')
  );
$$;

revoke all on function public.current_app_is_custom_role() from public, anon;
grant execute on function public.current_app_is_custom_role() to authenticated;

-- Vehicle visits: custom role access is still bounded by the user's assigned site
-- and the restrictive per-user action policies from the preceding migration.
drop policy if exists custom_role_vehicle_visits_select on public.vehicle_visits;
create policy custom_role_vehicle_visits_select on public.vehicle_visits
  for select to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );
drop policy if exists custom_role_vehicle_visits_insert on public.vehicle_visits;
create policy custom_role_vehicle_visits_insert on public.vehicle_visits
  for insert to authenticated with check (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );
drop policy if exists custom_role_vehicle_visits_update on public.vehicle_visits;
create policy custom_role_vehicle_visits_update on public.vehicle_visits
  for update to authenticated
  using (public.current_app_is_custom_role() and (public.current_app_site_id() is null or site_id = public.current_app_site_id()))
  with check (public.current_app_is_custom_role() and (public.current_app_site_id() is null or site_id = public.current_app_site_id()));
drop policy if exists custom_role_vehicle_visits_delete on public.vehicle_visits;
create policy custom_role_vehicle_visits_delete on public.vehicle_visits
  for delete to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );

-- Breakdown jobs and their read-only status timeline.
drop policy if exists custom_role_breakdown_jobs_select on public.breakdown_jobs;
create policy custom_role_breakdown_jobs_select on public.breakdown_jobs
  for select to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );
drop policy if exists custom_role_breakdown_jobs_insert on public.breakdown_jobs;
create policy custom_role_breakdown_jobs_insert on public.breakdown_jobs
  for insert to authenticated with check (
    public.current_app_is_custom_role()
    and created_by = auth.uid()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );
drop policy if exists custom_role_breakdown_jobs_update on public.breakdown_jobs;
create policy custom_role_breakdown_jobs_update on public.breakdown_jobs
  for update to authenticated
  using (public.current_app_is_custom_role() and (public.current_app_site_id() is null or site_id = public.current_app_site_id()))
  with check (public.current_app_is_custom_role() and (public.current_app_site_id() is null or site_id = public.current_app_site_id()));
drop policy if exists custom_role_breakdown_jobs_delete on public.breakdown_jobs;
create policy custom_role_breakdown_jobs_delete on public.breakdown_jobs
  for delete to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );
drop policy if exists custom_role_breakdown_status_history_select on public.breakdown_status_history;
create policy custom_role_breakdown_status_history_select on public.breakdown_status_history
  for select to authenticated using (
    public.current_app_is_custom_role()
    and exists (
      select 1 from public.breakdown_jobs b
      where b.id = breakdown_status_history.breakdown_job_id
        and (public.current_app_site_id() is null or b.site_id = public.current_app_site_id())
    )
  );

-- Daily and preventive maintenance.
drop policy if exists custom_role_maintenance_history_select on public.maintenance_history;
create policy custom_role_maintenance_history_select on public.maintenance_history
  for select to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );
drop policy if exists custom_role_maintenance_history_insert on public.maintenance_history;
create policy custom_role_maintenance_history_insert on public.maintenance_history
  for insert to authenticated with check (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );
drop policy if exists custom_role_maintenance_history_update on public.maintenance_history;
create policy custom_role_maintenance_history_update on public.maintenance_history
  for update to authenticated
  using (public.current_app_is_custom_role() and (public.current_app_site_id() is null or site_id = public.current_app_site_id()))
  with check (public.current_app_is_custom_role() and (public.current_app_site_id() is null or site_id = public.current_app_site_id()));
drop policy if exists custom_role_maintenance_history_delete on public.maintenance_history;
create policy custom_role_maintenance_history_delete on public.maintenance_history
  for delete to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );

drop policy if exists custom_role_preventive_maintenance_select on public.preventive_maintenance;
create policy custom_role_preventive_maintenance_select on public.preventive_maintenance
  for select to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );
drop policy if exists custom_role_preventive_maintenance_insert on public.preventive_maintenance;
create policy custom_role_preventive_maintenance_insert on public.preventive_maintenance
  for insert to authenticated with check (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );
drop policy if exists custom_role_preventive_maintenance_update on public.preventive_maintenance;
create policy custom_role_preventive_maintenance_update on public.preventive_maintenance
  for update to authenticated
  using (public.current_app_is_custom_role() and (public.current_app_site_id() is null or site_id = public.current_app_site_id()))
  with check (public.current_app_is_custom_role() and (public.current_app_site_id() is null or site_id = public.current_app_site_id()));
drop policy if exists custom_role_preventive_maintenance_delete on public.preventive_maintenance;
create policy custom_role_preventive_maintenance_delete on public.preventive_maintenance
  for delete to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );

-- Parts requests and receipts. Receipts inherit their site from the parent order.
drop policy if exists custom_role_parts_orders_select on public.parts_orders;
create policy custom_role_parts_orders_select on public.parts_orders
  for select to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );
drop policy if exists custom_role_parts_orders_insert on public.parts_orders;
create policy custom_role_parts_orders_insert on public.parts_orders
  for insert to authenticated with check (
    public.current_app_is_custom_role()
    and created_by = auth.uid()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );
drop policy if exists custom_role_parts_orders_update on public.parts_orders;
create policy custom_role_parts_orders_update on public.parts_orders
  for update to authenticated
  using (public.current_app_is_custom_role() and (public.current_app_site_id() is null or site_id = public.current_app_site_id()))
  with check (public.current_app_is_custom_role() and (public.current_app_site_id() is null or site_id = public.current_app_site_id()));
drop policy if exists custom_role_parts_orders_delete on public.parts_orders;
create policy custom_role_parts_orders_delete on public.parts_orders
  for delete to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );

drop policy if exists custom_role_parts_receipts_select on public.parts_receipts;
create policy custom_role_parts_receipts_select on public.parts_receipts
  for select to authenticated using (
    public.current_app_is_custom_role()
    and exists (
      select 1 from public.parts_orders po
      where po.id = parts_receipts.order_id
        and (public.current_app_site_id() is null or po.site_id = public.current_app_site_id())
    )
  );
drop policy if exists custom_role_parts_receipts_insert on public.parts_receipts;
create policy custom_role_parts_receipts_insert on public.parts_receipts
  for insert to authenticated with check (
    public.current_app_is_custom_role()
    and received_by = auth.uid()
    and exists (
      select 1 from public.parts_orders po
      where po.id = parts_receipts.order_id
        and (public.current_app_site_id() is null or po.site_id = public.current_app_site_id())
    )
  );
drop policy if exists custom_role_parts_receipts_update on public.parts_receipts;
create policy custom_role_parts_receipts_update on public.parts_receipts
  for update to authenticated
  using (
    public.current_app_is_custom_role()
    and exists (
      select 1 from public.parts_orders po
      where po.id = parts_receipts.order_id
        and (public.current_app_site_id() is null or po.site_id = public.current_app_site_id())
    )
  )
  with check (
    public.current_app_is_custom_role()
    and exists (
      select 1 from public.parts_orders po
      where po.id = parts_receipts.order_id
        and (public.current_app_site_id() is null or po.site_id = public.current_app_site_id())
    )
  );
drop policy if exists custom_role_parts_receipts_delete on public.parts_receipts;
create policy custom_role_parts_receipts_delete on public.parts_receipts
  for delete to authenticated using (
    public.current_app_is_custom_role()
    and exists (
      select 1 from public.parts_orders po
      where po.id = parts_receipts.order_id
        and (public.current_app_site_id() is null or po.site_id = public.current_app_site_id())
    )
  );

-- General Stores and PTC Assets.
drop policy if exists custom_role_general_store_items_select on public.general_store_items;
create policy custom_role_general_store_items_select on public.general_store_items
  for select to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );
drop policy if exists custom_role_general_store_items_insert on public.general_store_items;
create policy custom_role_general_store_items_insert on public.general_store_items
  for insert to authenticated with check (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );
drop policy if exists custom_role_general_store_items_update on public.general_store_items;
create policy custom_role_general_store_items_update on public.general_store_items
  for update to authenticated
  using (public.current_app_is_custom_role() and (public.current_app_site_id() is null or site_id = public.current_app_site_id()))
  with check (public.current_app_is_custom_role() and (public.current_app_site_id() is null or site_id = public.current_app_site_id()));
drop policy if exists custom_role_general_store_items_delete on public.general_store_items;
create policy custom_role_general_store_items_delete on public.general_store_items
  for delete to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );

drop policy if exists custom_role_general_store_item_history_select on public.general_store_item_history;
create policy custom_role_general_store_item_history_select on public.general_store_item_history
  for select to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );

drop policy if exists custom_role_ptc_assets_select on public.ptc_assets;
create policy custom_role_ptc_assets_select on public.ptc_assets
  for select to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id is null or site_id = public.current_app_site_id())
  );
drop policy if exists custom_role_ptc_assets_insert on public.ptc_assets;
create policy custom_role_ptc_assets_insert on public.ptc_assets
  for insert to authenticated with check (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id is null or site_id = public.current_app_site_id())
  );
drop policy if exists custom_role_ptc_assets_update on public.ptc_assets;
create policy custom_role_ptc_assets_update on public.ptc_assets
  for update to authenticated
  using (public.current_app_is_custom_role() and (public.current_app_site_id() is null or site_id is null or site_id = public.current_app_site_id()))
  with check (public.current_app_is_custom_role() and (public.current_app_site_id() is null or site_id is null or site_id = public.current_app_site_id()));
drop policy if exists custom_role_ptc_assets_delete on public.ptc_assets;
create policy custom_role_ptc_assets_delete on public.ptc_assets
  for delete to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id is null or site_id = public.current_app_site_id())
  );

-- Tasks & Projects can be assigned to a specific site or kept global.
drop policy if exists custom_role_tasks_projects_select on public.tasks_projects;
create policy custom_role_tasks_projects_select on public.tasks_projects
  for select to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id is null or site_id = public.current_app_site_id())
  );
drop policy if exists custom_role_tasks_projects_insert on public.tasks_projects;
create policy custom_role_tasks_projects_insert on public.tasks_projects
  for insert to authenticated with check (
    public.current_app_is_custom_role()
    and created_by = auth.uid()
    and (public.current_app_site_id() is null or site_id is null or site_id = public.current_app_site_id())
  );
drop policy if exists custom_role_tasks_projects_update on public.tasks_projects;
create policy custom_role_tasks_projects_update on public.tasks_projects
  for update to authenticated
  using (public.current_app_is_custom_role() and (public.current_app_site_id() is null or site_id is null or site_id = public.current_app_site_id()))
  with check (public.current_app_is_custom_role() and (public.current_app_site_id() is null or site_id is null or site_id = public.current_app_site_id()));
drop policy if exists custom_role_tasks_projects_delete on public.tasks_projects;
create policy custom_role_tasks_projects_delete on public.tasks_projects
  for delete to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id is null or site_id = public.current_app_site_id())
  );

-- Vehicle status history is visible only within the same assigned-site boundary.
drop policy if exists custom_role_vehicle_status_history_select on public.vehicle_status_history;
create policy custom_role_vehicle_status_history_select on public.vehicle_status_history
  for select to authenticated using (
    public.current_app_is_custom_role()
    and (public.current_app_site_id() is null or site_id = public.current_app_site_id())
  );

comment on function public.current_app_is_custom_role() is
  'True only for active non-built-in roles; custom-role table access is additionally gated by per-user module RLS and optional site scope.';
