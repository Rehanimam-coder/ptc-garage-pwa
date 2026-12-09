
drop policy if exists general_store_items_insert on public.general_store_items;
create policy general_store_items_insert on public.general_store_items
for insert to authenticated
with check (current_app_role()='supervisor' and site_id=current_app_site_id());

drop policy if exists general_store_items_update on public.general_store_items;
create policy general_store_items_update on public.general_store_items
for update to authenticated
using (current_app_role()='supervisor' and site_id=current_app_site_id())
with check (current_app_role()='supervisor' and site_id=current_app_site_id());

drop policy if exists general_store_items_admin_delete on public.general_store_items;
create policy general_store_items_supervisor_delete on public.general_store_items
for delete to authenticated
using (current_app_role()='supervisor' and site_id=current_app_site_id());
