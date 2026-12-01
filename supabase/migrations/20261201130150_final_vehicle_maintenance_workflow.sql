-- Finalize the vehicle maintenance workflow without rewriting existing records.
alter table public.vehicle_visits
  add column if not exists problem_category text;

alter table public.breakdown_jobs
  add column if not exists problem_category text;

alter table public.maintenance_history
  add column if not exists work_reference text,
  add column if not exists work_details jsonb not null default '[]'::jsonb;

alter table public.vehicle_visits
  drop constraint if exists vehicle_visits_problem_category_check;
alter table public.vehicle_visits
  add constraint vehicle_visits_problem_category_check
  check (problem_category is null or problem_category in ('Breakdown', 'Minor Fault'));

alter table public.breakdown_jobs
  drop constraint if exists breakdown_jobs_problem_category_check;
alter table public.breakdown_jobs
  add constraint breakdown_jobs_problem_category_check
  check (problem_category is null or problem_category in ('Breakdown', 'Minor Fault'));

create or replace function public.create_breakdown_job_for_vehicle_visit()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if lower(coalesce(new.purpose_of_visit, '')) like '%breakdown%' then
    insert into public.breakdown_jobs (
      site_id, ptc_id, vehicle_type, complaint, priority, status,
      started_at, source_vehicle_visit_id, created_by, problem_category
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
      coalesce(new.received_by, auth.uid()),
      coalesce(new.problem_category, 'Breakdown')
    )
    on conflict (source_vehicle_visit_id)
      where source_vehicle_visit_id is not null
    do nothing;
  end if;
  return new;
end;
$$;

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
  select s.name into v_site_name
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
      string_agg(
        nullif(trim(concat_ws(' — ',
          nullif(trim(item.value ->> 'work_done'), ''),
          nullif(trim(item.value ->> 'name'), ''),
          case when nullif(trim(item.value ->> 'quantity'), '') is not null
            then trim(item.value ->> 'quantity') || ' ' || coalesce(nullif(trim(item.value ->> 'unit'), ''), '') end,
          nullif(trim(item.value ->> 'reference_number'), ''),
          nullif(trim(item.value ->> 'remarks'), '')
        )), ''),
        E'\n' order by item.ordinality
      )
    into v_mechanic_names, v_worker_descriptions
    from jsonb_array_elements(coalesce(new.work_details, '[]'::jsonb))
      with ordinality as item(value, ordinality);

    v_remark := concat_ws(' | ',
      case when nullif(trim(coalesce(new.final_work_description, '')), '') is not null
        then 'Final work: ' || trim(new.final_work_description) end,
      case when nullif(trim(coalesce(v_worker_descriptions, '')), '') is not null
        then 'Work entries: ' || trim(v_worker_descriptions) end,
      case when nullif(trim(coalesce(new.parts_used, '')), '') is not null
        then 'Parts used: ' || trim(new.parts_used) end,
      case when nullif(trim(coalesce(new.work_completed_by, '')), '') is not null
        then 'Work completed by: ' || trim(new.work_completed_by) end,
      case when nullif(trim(coalesce(new.out_remark, '')), '') is not null
        then 'OUT remarks: ' || trim(new.out_remark) end
    );

    update public.maintenance_history
       set mechanic_name = coalesce(nullif(v_mechanic_names, ''), mechanic_name),
           work_spare_parts = coalesce(nullif(trim(coalesce(new.final_work_description, '')), ''), work_spare_parts),
           work_description = coalesce(nullif(trim(coalesce(new.final_work_description, '')), ''), nullif(v_worker_descriptions, ''), work_description),
           parts = coalesce(nullif(trim(coalesce(new.parts_used, '')), ''), parts),
           driver_name = coalesce(nullif(trim(coalesce(new.driver_name, '')), ''), driver_name),
           work_details = coalesce(new.work_details, '[]'::jsonb),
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
      case when nullif(trim(coalesce(v_worker ->> 'remarks', '')), '') is not null
        then 'Work remarks: ' || trim(v_worker ->> 'remarks') end,
      case when nullif(trim(coalesce(new.final_work_description, '')), '') is not null
        then 'Final work: ' || trim(new.final_work_description) end,
      case when nullif(trim(coalesce(new.parts_used, '')), '') is not null
        then 'Parts used: ' || trim(new.parts_used) end,
      case when nullif(trim(coalesce(new.work_completed_by, '')), '') is not null
        then 'Work completed by: ' || trim(new.work_completed_by) end,
      case when nullif(trim(coalesce(new.out_remark, '')), '') is not null
        then 'OUT remarks: ' || trim(new.out_remark) end
    );

    if not exists (
      select 1 from public.maintenance_history h
      where h.source_sheet = 'Vehicle OUT' and h.ref_number = v_ref_number
    ) then
      insert into public.maintenance_history (
        maintenance_date, ptc_id, vehicle_number, site_id, source_site,
        work_spare_parts, unit, quantity, mechanic_name, ref_number,
        work_reference, remark, source_sheet, source_file, created_by,
        vehicle_type, work_description, parts, driver_name, work_details
      ) values (
        (coalesce(new.out_at, now()) at time zone 'Asia/Dubai')::date,
        new.ptc_id,
        new.vehicle_type,
        new.site_id,
        v_site_name,
        trim(v_worker ->> 'work_done'),
        nullif(trim(coalesce(v_worker ->> 'unit', '')), ''),
        case
          when coalesce(v_worker ->> 'quantity', '') ~ '^\s*[+-]?[0-9]+(\.[0-9]+)?\s*$'
            then trim(v_worker ->> 'quantity')::numeric
          else null
        end,
        trim(v_worker ->> 'name'),
        v_ref_number,
        nullif(trim(coalesce(v_worker ->> 'reference_number', '')), ''),
        nullif(v_remark, ''),
        'Vehicle OUT',
        'PTC Garage App',
        new.released_by,
        new.vehicle_type,
        trim(v_worker ->> 'work_done'),
        new.parts_used,
        new.driver_name,
        jsonb_build_array(v_worker)
      );
    end if;
  end loop;

  return new;
end;
$$;

comment on column public.vehicle_visits.problem_category is
  'Breakdown classification: Breakdown or Minor Fault; independent from vehicle repair progress.';
comment on column public.breakdown_jobs.problem_category is
  'Breakdown classification: Breakdown or Minor Fault; independent from job progress.';
comment on column public.maintenance_history.work_reference is
  'Work-item reference number entered by the workshop; ref_number remains the internal source key.';
comment on column public.maintenance_history.work_details is
  'Structured work-entry details captured during Vehicle OUT.';
