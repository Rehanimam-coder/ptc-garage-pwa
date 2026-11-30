-- Automatically add one Maintenance History row per mechanic when a vehicle is released.
-- The existing vehicle_visits.work_details JSON remains the source of truth.

create policy "maintenance_history_supervisor_insert"
on public.maintenance_history
for insert
to authenticated
with check (
  current_app_role() = 'supervisor'
  and site_id = current_app_site_id()
);

create or replace function public.record_vehicle_out_in_maintenance_history()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_item record;
  v_worker jsonb;
  v_ordinal bigint;
  v_site_name text;
  v_ref_number text;
  v_remark text;
begin
  select s.name
    into v_site_name
    from public.sites s
   where s.id = new.site_id;

  for v_item in
    select item.value as worker, item.ordinality as ordinality
      from jsonb_array_elements(coalesce(new.work_details, '[]'::jsonb))
           with ordinality as item(value, ordinality)
  loop
    v_worker := v_item.worker;
    v_ordinal := v_item.ordinality;

    if nullif(trim(coalesce(v_worker ->> 'name', '')), '') is null
       or nullif(trim(coalesce(v_worker ->> 'work_done', '')), '') is null then
      continue;
    end if;

    v_ref_number := new.id::text || ':' || v_ordinal::text;
    v_remark := concat_ws(E'\\n',
      case when nullif(trim(coalesce(v_worker ->> 'designation', '')), '') is not null
        then 'Designation: ' || trim(v_worker ->> 'designation') end,
      case when nullif(trim(coalesce(new.final_work_description, '')), '') is not null
        then 'Final work: ' || trim(new.final_work_description) end,
      case when nullif(trim(coalesce(new.parts_used, '')), '') is not null
        then 'Parts used: ' || trim(new.parts_used) end,
      case when nullif(trim(coalesce(new.work_completed_by, '')), '') is not null
        then 'Work completed by: ' || trim(new.work_completed_by) end,
      case when nullif(trim(coalesce(new.driver_name, '')), '') is not null
        then 'Driver handover: ' || trim(new.driver_name) end,
      case when nullif(trim(coalesce(new.out_remark, '')), '') is not null
        then 'OUT remarks: ' || trim(new.out_remark) end
    );

    if not exists (
      select 1
        from public.maintenance_history h
       where h.source_sheet = 'Vehicle OUT'
         and h.ref_number = v_ref_number
    ) then
      insert into public.maintenance_history (
        maintenance_date,
        ptc_id,
        vehicle_number,
        site_id,
        source_site,
        work_spare_parts,
        mechanic_name,
        ref_number,
        remark,
        source_sheet,
        source_file,
        created_by
      ) values (
        (coalesce(new.out_at, now()) at time zone 'Asia/Dubai')::date,
        new.ptc_id,
        new.vehicle_type,
        new.site_id,
        v_site_name,
        trim(v_worker ->> 'work_done'),
        trim(v_worker ->> 'name'),
        v_ref_number,
        nullif(v_remark, ''),
        'Vehicle OUT',
        'PTC Garage App',
        new.released_by
      );
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists trg_vehicle_out_maintenance_history on public.vehicle_visits;

create trigger trg_vehicle_out_maintenance_history
after update of status on public.vehicle_visits
for each row
when (old.status is distinct from new.status and new.status = 'OUT')
execute function public.record_vehicle_out_in_maintenance_history();
