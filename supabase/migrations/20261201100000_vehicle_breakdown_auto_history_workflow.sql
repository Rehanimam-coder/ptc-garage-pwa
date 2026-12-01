-- Vehicle IN -> automatic Breakdown Job -> Admin completion -> Maintenance History -> Vehicle OUT.
-- Additive workflow migration. Existing vehicle visit and maintenance records are retained.

-- Breakdown jobs are created from Vehicle IN, so supervisors need insert access only.
-- Only Admin can edit or delete breakdown jobs/statuses.
drop policy if exists breakdown_jobs_write on public.breakdown_jobs;
drop policy if exists breakdown_jobs_insert on public.breakdown_jobs;
drop policy if exists breakdown_jobs_admin_update on public.breakdown_jobs;
drop policy if exists breakdown_jobs_admin_delete on public.breakdown_jobs;

create policy breakdown_jobs_insert
on public.breakdown_jobs
for insert
to authenticated
with check (
  current_app_role() = 'admin'
  or (
    current_app_role() = 'supervisor'
    and site_id = current_app_site_id()
    and created_by = auth.uid()
    and source_vehicle_visit_id is not null
    and exists (
      select 1
      from public.vehicle_visits v
      where v.id = source_vehicle_visit_id
        and v.site_id = current_app_site_id()
        and v.received_by = auth.uid()
        and lower(coalesce(v.purpose_of_visit, '')) like '%breakdown%'
    )
  )
);

create policy breakdown_jobs_admin_update
on public.breakdown_jobs
for update
to authenticated
using (current_app_role() = 'admin')
with check (current_app_role() = 'admin');

create policy breakdown_jobs_admin_delete
on public.breakdown_jobs
for delete
to authenticated
using (current_app_role() = 'admin');

alter table public.breakdown_jobs
  drop constraint if exists breakdown_jobs_status_check;

alter table public.breakdown_jobs
  add constraint breakdown_jobs_status_check
  check (status = any (array['Open','In Progress','Waiting for Parts','Check in Progress','Completed','Cancelled']::text[]));

alter table public.breakdown_jobs
  alter column status set default 'Check in Progress';

alter table public.vehicle_visits
  alter column vehicle_status set default 'Check in Progress';

grant select, insert, update, delete on public.breakdown_jobs to authenticated;

-- A breakdown history row is created at Admin completion and then updated at Vehicle OUT.
create unique index if not exists maintenance_history_vehicle_breakdown_ref_uidx
on public.maintenance_history (ref_number)
where source_sheet = 'Vehicle Breakdown' and ref_number is not null;

-- Supervisors may update only the same-site, app-generated breakdown history row
-- when they complete the Vehicle OUT handover. The UI does not expose general history editing.
drop policy if exists maintenance_history_supervisor_update_vehicle_breakdown on public.maintenance_history;
create policy maintenance_history_supervisor_update_vehicle_breakdown
on public.maintenance_history
for update
to authenticated
using (
  current_app_role() = 'supervisor'
  and site_id = current_app_site_id()
  and source_sheet = 'Vehicle Breakdown'
)
with check (
  current_app_role() = 'supervisor'
  and site_id = current_app_site_id()
  and source_sheet = 'Vehicle Breakdown'
);

grant select, insert, update on public.maintenance_history to authenticated;

-- Keep breakdown timing fields consistent with the selected status.
create or replace function public.set_breakdown_job_status_timestamps()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.status = 'Check in Progress' then
    new.started_at := coalesce(new.started_at, now());
  elsif new.status = 'Completed' then
    new.started_at := coalesce(new.started_at, now());
    new.completed_at := coalesce(new.completed_at, now());
  end if;
  return new;
end;
$$;

drop trigger if exists breakdown_jobs_status_timestamps on public.breakdown_jobs;
create trigger breakdown_jobs_status_timestamps
before insert or update of status on public.breakdown_jobs
for each row
execute function public.set_breakdown_job_status_timestamps();

-- Automatically create one linked Breakdown Job whenever a Vehicle IN purpose is Breakdown.
create or replace function public.create_breakdown_job_for_vehicle_visit()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if lower(coalesce(new.purpose_of_visit, '')) like '%breakdown%' then
    insert into public.breakdown_jobs (
      site_id,
      ptc_id,
      vehicle_type,
      complaint,
      priority,
      status,
      started_at,
      source_vehicle_visit_id,
      created_by
    )
    values (
      new.site_id,
      new.ptc_id,
      coalesce(nullif(trim(new.vehicle_type), ''), 'Vehicle'),
      coalesce(nullif(trim(new.complaint), ''), 'Breakdown reported at garage'),
      'Normal',
      'Check in Progress',
      coalesce(new.in_at, now()),
      new.id,
      coalesce(new.received_by, auth.uid())
    )
    on conflict (source_vehicle_visit_id)
      where source_vehicle_visit_id is not null
    do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists vehicle_in_auto_create_breakdown_job on public.vehicle_visits;
create trigger vehicle_in_auto_create_breakdown_job
after insert on public.vehicle_visits
for each row
execute function public.create_breakdown_job_for_vehicle_visit();

-- Backfill earlier Vehicle IN breakdown records without changing the original visits.
insert into public.breakdown_jobs (
  site_id,
  ptc_id,
  vehicle_type,
  complaint,
  priority,
  status,
  started_at,
  completed_at,
  source_vehicle_visit_id,
  created_by
)
select
  v.site_id,
  v.ptc_id,
  coalesce(nullif(trim(v.vehicle_type), ''), 'Vehicle'),
  coalesce(nullif(trim(v.complaint), ''), 'Breakdown reported at garage'),
  'Normal',
  case
    when v.status = 'OUT' or v.vehicle_status in ('Completed', 'Complete') then 'Completed'
    when v.vehicle_status = 'Waiting for Parts' then 'Waiting for Parts'
    else 'Check in Progress'
  end,
  coalesce(v.repair_started_at, v.in_at),
  case when v.status = 'OUT' or v.vehicle_status in ('Completed', 'Complete')
    then coalesce(v.repair_completed_at, v.out_at) else null end,
  v.id,
  coalesce(v.received_by, v.released_by)
from public.vehicle_visits v
where lower(coalesce(v.purpose_of_visit, '')) like '%breakdown%'
on conflict (source_vehicle_visit_id)
  where source_vehicle_visit_id is not null
do nothing;

-- Admin status updates are reflected on the linked Vehicle IN record.
-- Marking Completed creates the one Maintenance History row while the vehicle remains IN.
create or replace function public.sync_breakdown_job_to_vehicle_visit()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.source_vehicle_visit_id is null
     or new.status is not distinct from old.status
     or new.status not in ('Waiting for Parts', 'Check in Progress', 'Completed') then
    return new;
  end if;

  update public.vehicle_visits
  set vehicle_status = new.status,
      vehicle_status_updated_at = now(),
      open_reason = case
        when new.status = 'Waiting for Parts'
          then nullif(trim(coalesce(new.remarks, '')), '')
        else null
      end,
      repair_started_at = case
        when new.status in ('Check in Progress', 'Completed')
          then coalesce(repair_started_at, new.started_at, now())
        else repair_started_at
      end,
      repair_completed_at = case
        when new.status = 'Completed'
          then coalesce(repair_completed_at, new.completed_at, now())
        else repair_completed_at
      end
  where id = new.source_vehicle_visit_id
    and status = 'IN';

  if new.status = 'Completed' then
    insert into public.maintenance_history (
      maintenance_date,
      ptc_id,
      vehicle_number,
      site_id,
      source_site,
      work_spare_parts,
      ref_number,
      remark,
      source_sheet,
      source_file,
      created_by,
      vehicle_type,
      work_description
    )
    select
      (coalesce(v.repair_completed_at, new.completed_at, now()) at time zone 'Asia/Dubai')::date,
      v.ptc_id,
      v.vehicle_type,
      v.site_id,
      s.name,
      v.complaint,
      'VEHICLE-BREAKDOWN:' || v.id::text,
      concat_ws(' | ', 'Breakdown marked Completed by Admin. Vehicle remains IN until Supervisor completes Vehicle OUT.', 'Original complaint: ' || coalesce(v.complaint, '—')),
      'Vehicle Breakdown',
      'PTC Garage App',
      coalesce(v.received_by, new.created_by),
      v.vehicle_type,
      v.complaint
    from public.vehicle_visits v
    left join public.sites s on s.id = v.site_id
    where v.id = new.source_vehicle_visit_id
    on conflict (ref_number)
      where source_sheet = 'Vehicle Breakdown' and ref_number is not null
    do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists breakdown_job_sync_vehicle_visit on public.breakdown_jobs;
create trigger breakdown_job_sync_vehicle_visit
after update of status on public.breakdown_jobs
for each row
execute function public.sync_breakdown_job_to_vehicle_visit();

-- Preserve already-completed breakdowns in Maintenance History where the old Vehicle OUT
-- trigger did not already create per-mechanic history rows.
insert into public.maintenance_history (
  maintenance_date,
  ptc_id,
  vehicle_number,
  site_id,
  source_site,
  work_spare_parts,
  ref_number,
  remark,
  source_sheet,
  source_file,
  created_by,
  vehicle_type,
  work_description,
  parts,
  driver_name
)
select
  (coalesce(v.repair_completed_at, v.out_at, v.in_at, now()) at time zone 'Asia/Dubai')::date,
  v.ptc_id,
  v.vehicle_type,
  v.site_id,
  s.name,
  v.complaint,
  'VEHICLE-BREAKDOWN:' || v.id::text,
  concat_ws(' | ',
    'Backfilled completed breakdown',
    nullif(v.final_work_description, ''),
    case when nullif(v.parts_used, '') is not null then 'Parts used: ' || v.parts_used end,
    case when nullif(v.driver_name, '') is not null then 'Driver: ' || v.driver_name end
  ),
  'Vehicle Breakdown',
  'PTC Garage App',
  coalesce(v.received_by, v.released_by),
  v.vehicle_type,
  coalesce(nullif(v.final_work_description, ''), v.complaint),
  v.parts_used,
  v.driver_name
from public.vehicle_visits v
left join public.sites s on s.id = v.site_id
join public.breakdown_jobs b on b.source_vehicle_visit_id = v.id
where b.status = 'Completed'
  and not exists (
    select 1
    from public.maintenance_history h
    where h.source_sheet = 'Vehicle OUT'
      and h.ref_number like v.id::text || ':%'
  )
on conflict (ref_number)
  where source_sheet = 'Vehicle Breakdown' and ref_number is not null
do nothing;

-- Enforce the same release rule in the database, not only in the Vehicle OUT dropdown.
create or replace function public.require_completed_breakdown_before_vehicle_out()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.status = 'IN'
     and new.status = 'OUT'
     and lower(coalesce(new.purpose_of_visit, '')) like '%breakdown%'
     and not exists (
       select 1
       from public.breakdown_jobs b
       where b.source_vehicle_visit_id = new.id
         and b.status = 'Completed'
     ) then
    raise exception 'Admin must mark this breakdown Completed before Vehicle OUT.';
  end if;
  return new;
end;
$$;

drop trigger if exists vehicle_visits_require_completed_breakdown_for_out on public.vehicle_visits;
create trigger vehicle_visits_require_completed_breakdown_for_out
before update of status on public.vehicle_visits
for each row
execute function public.require_completed_breakdown_before_vehicle_out();

-- At Vehicle OUT, update the existing breakdown history row instead of creating duplicates.
-- Non-breakdown visits retain the previous per-mechanic Vehicle OUT history behavior.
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
  v_mechanic_names text;
  v_worker_descriptions text;
begin
  select s.name
    into v_site_name
    from public.sites s
   where s.id = new.site_id;

  if lower(coalesce(new.purpose_of_visit, '')) like '%breakdown%' then
    v_ref_number := 'VEHICLE-BREAKDOWN:' || new.id::text;

    select
      string_agg(
        nullif(trim(concat_ws(' ', nullif(trim(item.value ->> 'name'), ''),
          case when nullif(trim(item.value ->> 'designation'), '') is not null
            then '(' || trim(item.value ->> 'designation') || ')' end)), ''),
        ', ' order by item.ordinality
      ),
      string_agg(nullif(trim(item.value ->> 'work_done'), ''), E'\n' order by item.ordinality)
    into v_mechanic_names, v_worker_descriptions
    from jsonb_array_elements(coalesce(new.work_details, '[]'::jsonb))
      with ordinality as item(value, ordinality);

    v_remark := concat_ws(' | ',
      case when nullif(trim(coalesce(new.final_work_description, '')), '') is not null
        then 'Final work: ' || trim(new.final_work_description) end,
      case when nullif(trim(coalesce(v_worker_descriptions, '')), '') is not null
        then 'Mechanic work: ' || trim(v_worker_descriptions) end,
      case when nullif(trim(coalesce(new.parts_used, '')), '') is not null
        then 'Parts used: ' || trim(new.parts_used) end,
      case when nullif(trim(coalesce(new.work_completed_by, '')), '') is not null
        then 'Work completed by: ' || trim(new.work_completed_by) end,
      case when nullif(trim(coalesce(new.driver_name, '')), '') is not null
        then 'Driver handover: ' || trim(new.driver_name) end,
      case when nullif(trim(coalesce(new.out_remark, '')), '') is not null
        then 'OUT remarks: ' || trim(new.out_remark) end
    );

    update public.maintenance_history
       set mechanic_name = coalesce(nullif(v_mechanic_names, ''), mechanic_name),
           work_spare_parts = coalesce(nullif(trim(coalesce(new.final_work_description, '')), ''), work_spare_parts),
           work_description = coalesce(
             nullif(trim(coalesce(new.final_work_description, '')), ''),
             nullif(v_worker_descriptions, ''),
             work_description
           ),
           parts = coalesce(nullif(trim(coalesce(new.parts_used, '')), ''), parts),
           driver_name = coalesce(nullif(trim(coalesce(new.driver_name, '')), ''), driver_name),
           remark = concat_ws(' | ', nullif(remark, ''), nullif(v_remark, ''))
     where source_sheet = 'Vehicle Breakdown'
       and ref_number = v_ref_number;

    return new;
  end if;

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
    v_remark := concat_ws(' | ',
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
        created_by,
        vehicle_type,
        work_description,
        parts,
        driver_name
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
        new.released_by,
        new.vehicle_type,
        trim(v_worker ->> 'work_done'),
        new.parts_used,
        new.driver_name
      );
    end if;
  end loop;

  return new;
end;
$$;
