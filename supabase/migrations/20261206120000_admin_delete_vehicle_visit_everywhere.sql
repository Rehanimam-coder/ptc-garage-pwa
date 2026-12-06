-- Admin-only permanent deletion of one vehicle visit and every app-generated record tied to it.
-- Other visits belonging to the same PTC ID are intentionally untouched.
create or replace function public.admin_delete_vehicle_visit(p_visit_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_visit public.vehicle_visits%rowtype;
  v_order_ids uuid[];
  v_receipt_ids uuid[];
  v_breakdown_ids uuid[];
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null or public.current_app_role() <> 'admin' then
    raise exception 'Only an authenticated Admin can permanently delete a vehicle visit'
      using errcode = '42501';
  end if;

  select * into v_visit
  from public.vehicle_visits
  where id = p_visit_id
  for update;

  if not found then
    raise exception 'Vehicle visit not found';
  end if;

  select coalesce(array_agg(id), array[]::uuid[])
    into v_order_ids
  from public.parts_orders
  where vehicle_visit_id = p_visit_id;

  select coalesce(array_agg(id), array[]::uuid[])
    into v_receipt_ids
  from public.parts_receipts
  where order_id = any(v_order_ids);

  select coalesce(array_agg(id), array[]::uuid[])
    into v_breakdown_ids
  from public.breakdown_jobs
  where source_vehicle_visit_id = p_visit_id
     or vehicle_visit_id = p_visit_id;

  -- Remove generated history and status timeline entries for this visit only.
  delete from public.maintenance_history
  where (source_sheet = 'Vehicle OUT' and ref_number like p_visit_id::text || ':%')
     or (source_sheet = 'Vehicle Breakdown' and ref_number = 'VEHICLE-BREAKDOWN:' || p_visit_id::text);

  delete from public.vehicle_status_history
  where vehicle_visit_id = p_visit_id;

  -- Remove dependent operational rows before their parent visit.
  if cardinality(v_receipt_ids) > 0 then
    delete from public.parts_receipts where id = any(v_receipt_ids);
  end if;

  if cardinality(v_order_ids) > 0 then
    delete from public.parts_orders where id = any(v_order_ids);
  end if;

  if cardinality(v_breakdown_ids) > 0 then
    delete from public.breakdown_jobs where id = any(v_breakdown_ids);
  end if;

  delete from public.vehicle_visits where id = p_visit_id;

  -- Clear audit snapshots of the deleted source data, but retain a minimal
  -- deletion event so Admin can still see that a record was removed.
  delete from public.audit_logs
  where (module = 'vehicle_visits' and record_id = p_visit_id::text)
     or (module = 'parts_orders' and record_id in (select unnest(v_order_ids)::text))
     or (module = 'parts_receipts' and record_id in (select unnest(v_receipt_ids)::text))
     or (module = 'breakdown_jobs' and record_id in (select unnest(v_breakdown_ids)::text))
     or (details -> 'record' ->> 'vehicle_visit_id' = p_visit_id::text)
     or (details -> 'record' ->> 'source_vehicle_visit_id' = p_visit_id::text);

  insert into public.audit_logs(user_id, action, module, record_id, details)
  values (
    v_user_id,
    'permanent_delete',
    'vehicle_visits',
    p_visit_id::text,
    jsonb_build_object(
      'deleted', true,
      'ptc_id', v_visit.ptc_id,
      'vehicle_type', v_visit.vehicle_type,
      'site_id', v_visit.site_id,
      'in_at', v_visit.in_at,
      'linked_parts_orders', cardinality(v_order_ids),
      'linked_parts_receipts', cardinality(v_receipt_ids),
      'linked_breakdown_jobs', cardinality(v_breakdown_ids)
    )
  );
end;
$$;

revoke all on function public.admin_delete_vehicle_visit(uuid) from public;
grant execute on function public.admin_delete_vehicle_visit(uuid) to authenticated;
