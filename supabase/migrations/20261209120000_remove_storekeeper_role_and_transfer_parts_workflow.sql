-- Remove Storekeeper as a system role and move parts operations to Admin + assigned Supervisors.
-- Existing Storekeeper login is retained but deactivated; operational records remain unchanged.

alter table public.profiles disable trigger guard_profile_self_update;
update public.profiles
set role = 'manager', is_active = false, site_id = null, updated_at = now()
where role = 'storekeeper';
alter table public.profiles enable trigger guard_profile_self_update;

update auth.users u
set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role','manager','site_id',null)
where u.id in (select user_id from public.profiles where role='manager' and is_active=false);

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role = any (array['admin','supervisor','manager']::text[]));

drop policy if exists parts_orders_storekeeper_update_purchase_fields on public.parts_orders;
drop policy if exists parts_orders_storekeeper_update_request_fields on public.parts_orders;

drop policy if exists general_store_items_insert on public.general_store_items;
create policy general_store_items_insert on public.general_store_items for insert to authenticated
with check (current_app_role()='admin' or (current_app_role()='supervisor' and site_id=current_app_site_id()));

drop policy if exists general_store_items_read on public.general_store_items;
create policy general_store_items_read on public.general_store_items for select to authenticated
using (current_app_role()='admin' or (current_app_role()='supervisor' and site_id=current_app_site_id()));

drop policy if exists general_store_items_update on public.general_store_items;
create policy general_store_items_update on public.general_store_items for update to authenticated
using (current_app_role()='admin' or (current_app_role()='supervisor' and site_id=current_app_site_id()))
with check (current_app_role()='admin' or (current_app_role()='supervisor' and site_id=current_app_site_id()));

drop policy if exists general_store_item_history_read on public.general_store_item_history;
create policy general_store_item_history_read on public.general_store_item_history for select to authenticated
using (current_app_role()='admin' or (current_app_role()='supervisor' and site_id=current_app_site_id()));

drop policy if exists parts_orders_read on public.parts_orders;
create policy parts_orders_read on public.parts_orders for select to authenticated
using (current_app_role()='admin' or (current_app_role()='supervisor' and site_id=current_app_site_id()));

drop policy if exists parts_receipts_read on public.parts_receipts;
create policy parts_receipts_read on public.parts_receipts for select to authenticated
using (
 current_app_role()='admin'
 or (current_app_role()='supervisor' and exists (
   select 1 from public.parts_orders po where po.id=parts_receipts.order_id and po.site_id=current_app_site_id()
 ))
);

drop policy if exists procurement_approval_read on public.procurement_approval_history;
create policy procurement_approval_read on public.procurement_approval_history for select to authenticated
using (exists (select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.is_active=true and p.role='admin'));

drop policy if exists procurement_purchases_insert on public.procurement_purchases;
create policy procurement_purchases_insert on public.procurement_purchases for insert to authenticated
with check (purchased_by=(select auth.uid()) and exists (
 select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.is_active=true and p.role='admin'
));

drop policy if exists procurement_purchases_read on public.procurement_purchases;
create policy procurement_purchases_read on public.procurement_purchases for select to authenticated
using (exists (select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.is_active=true and p.role='admin'));

drop policy if exists procurement_items_read on public.procurement_request_items;
create policy procurement_items_read on public.procurement_request_items for select to authenticated
using (exists (select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.is_active=true and p.role='admin'));

drop policy if exists procurement_items_write on public.procurement_request_items;
create policy procurement_items_write on public.procurement_request_items for all to authenticated
using (exists (select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.is_active=true and p.role='admin'))
with check (exists (select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.is_active=true and p.role='admin'));

drop policy if exists procurement_requests_insert on public.procurement_requests;
create policy procurement_requests_insert on public.procurement_requests for insert to authenticated
with check (created_by=(select auth.uid()) and exists (
 select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.is_active=true and p.role='admin'
));

drop policy if exists procurement_requests_read on public.procurement_requests;
create policy procurement_requests_read on public.procurement_requests for select to authenticated
using (exists (select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.is_active=true and p.role='admin'));

drop policy if exists procurement_requests_update on public.procurement_requests;
create policy procurement_requests_update on public.procurement_requests for update to authenticated
using (exists (select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.is_active=true and p.role='admin'))
with check (exists (select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.is_active=true and p.role='admin'));

drop policy if exists procurement_suppliers_read on public.procurement_suppliers;
create policy procurement_suppliers_read on public.procurement_suppliers for select to authenticated
using (exists (select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.is_active=true and p.role='admin'));

drop policy if exists sites_read_staff on public.sites;
create policy sites_read_staff on public.sites for select to authenticated
using (current_app_role()='admin' or id=current_app_site_id());

drop policy if exists tasks_projects_read on public.tasks_projects;
create policy tasks_projects_read on public.tasks_projects for select to authenticated
using (current_app_role()='admin' or site_id is null or (current_app_role()='supervisor' and site_id=current_app_site_id()));

create or replace function public.guard_parts_order_updates()
returns trigger language plpgsql set search_path=''
as $function$
begin
  if public.current_app_role() = 'admin' then
    if new.status is distinct from old.status then
      raise exception 'Admin cannot manually change the order status. Request registration moves it automatically.';
    end if;
    if (to_jsonb(new) - array['request_number','request_date','supplier_company_name','invoice_number','invoice_date','invoice_cost','invoice_currency','status','purchased_at','purchased_by','updated_at'])
       is distinct from
       (to_jsonb(old) - array['request_number','request_date','supplier_company_name','invoice_number','invoice_date','invoice_cost','invoice_currency','status','purchased_at','purchased_by','updated_at']) then
      raise exception 'Admin may update only Request Number, Request Date and invoice details in the parts workflow.';
    end if;
    if old.status = 'ordered' and nullif(trim(new.request_number), '') is not null and new.request_date is not null then
      new.status := 'purchased';
      new.purchased_at := coalesce(old.purchased_at, now());
      new.purchased_by := auth.uid();
    end if;
  end if;
  if public.current_app_role() = 'supervisor' then
    if pg_trigger_depth() <= 1 then
      if new is distinct from old then
        raise exception 'Supervisors create parts requests and confirm physical receipts; purchasing details are Admin-only.';
      end if;
    elsif (to_jsonb(new) - 'status' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at') then
      raise exception 'Receipt processing may update only the parts order status.';
    end if;
  end if;
  return new;
end;
$function$;
