
drop policy if exists parts_orders_admin_delete on public.parts_orders;

drop policy if exists parts_orders_insert on public.parts_orders;
create policy parts_orders_insert on public.parts_orders
for insert to authenticated
with check (
  created_by = (select auth.uid())
  and current_app_role() = 'supervisor'
  and site_id = current_app_site_id()
);

drop policy if exists parts_receipts_admin_delete on public.parts_receipts;
drop policy if exists parts_receipts_admin_update on public.parts_receipts;

drop policy if exists parts_receipts_insert on public.parts_receipts;
create policy parts_receipts_insert on public.parts_receipts
for insert to authenticated
with check (
  received_by = (select auth.uid())
  and current_app_role() = 'supervisor'
  and exists (
    select 1 from public.parts_orders po
    where po.id = parts_receipts.order_id
      and po.site_id = current_app_site_id()
  )
);
