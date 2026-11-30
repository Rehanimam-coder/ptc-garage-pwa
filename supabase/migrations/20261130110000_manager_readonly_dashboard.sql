-- Add a dedicated read-only Manager role for all-site reporting.
-- This migration adds SELECT-only policies; it does not grant operational writes.

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check
  check (role = any (array['admin'::text, 'supervisor'::text, 'storekeeper'::text, 'manager'::text]));

create policy sites_manager_read
  on public.sites for select to authenticated
  using (public.current_app_role() = 'manager');

create policy vehicle_visits_manager_read
  on public.vehicle_visits for select to authenticated
  using (public.current_app_role() = 'manager');

create policy parts_orders_manager_read
  on public.parts_orders for select to authenticated
  using (public.current_app_role() = 'manager');

create policy parts_receipts_manager_read
  on public.parts_receipts for select to authenticated
  using (public.current_app_role() = 'manager');

create policy breakdown_jobs_manager_read
  on public.breakdown_jobs for select to authenticated
  using (public.current_app_role() = 'manager');

create policy preventive_maintenance_manager_read
  on public.preventive_maintenance for select to authenticated
  using (public.current_app_role() = 'manager');

create policy maintenance_history_manager_read
  on public.maintenance_history for select to authenticated
  using (public.current_app_role() = 'manager');

create policy ptc_assets_manager_read
  on public.ptc_assets for select to authenticated
  using (public.current_app_role() = 'manager');

create policy general_store_items_manager_read
  on public.general_store_items for select to authenticated
  using (public.current_app_role() = 'manager');
