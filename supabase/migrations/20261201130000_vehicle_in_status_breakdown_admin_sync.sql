-- Vehicle IN manual status, admin-controlled breakdown progress, and synchronized history.
alter table public.breakdown_jobs drop constraint if exists breakdown_jobs_status_check;
alter table public.breakdown_jobs add constraint breakdown_jobs_status_check
  check (status = any (array['Open','In Progress','Waiting for Parts','Check in Progress','Work in Progress','Completed','Done','Cancelled']::text[]));

create or replace function public.set_breakdown_job_status_timestamps()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.status in ('Check in Progress','Work in Progress') then
    new.started_at := coalesce(new.started_at, now());
  elsif new.status in ('Completed','Done') then
    new.started_at := coalesce(new.started_at, now());
    new.completed_at := coalesce(new.completed_at, now());
  end if;
  return new;
end;
$$;

create or replace function public.create_breakdown_job_for_vehicle_visit()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if lower(coalesce(new.purpose_of_visit, '')) like '%breakdown%' then
    insert into public.breakdown_jobs (
      site_id, ptc_id, vehicle_type, complaint, priority, status, started_at,
      completed_at, source_vehicle_visit_id, created_by
    ) values (
      new.site_id, new.ptc_id,
      coalesce(nullif(trim(new.vehicle_type), ''), 'Vehicle'),
      coalesce(nullif(trim(new.complaint), ''), 'Breakdown reported at garage'),
      'Normal',
      case when new.vehicle_status in ('Waiting for Parts','Work in Progress','Completed','Done')
        then new.vehicle_status else 'Check in Progress' end,
      coalesce(new.repair_started_at, new.in_at, now()),
      case when new.vehicle_status in ('Completed','Done') then coalesce(new.repair_completed_at, now()) else null end,
      new.id, coalesce(new.received_by, auth.uid())
    )
    on conflict (source_vehicle_visit_id) where source_vehicle_visit_id is not null do nothing;
  end if;
  return new;
end;
$$;

create or replace function public.sync_breakdown_job_to_vehicle_visit()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  v_done boolean;
begin
  if new.source_vehicle_visit_id is null then return new; end if;
  if TG_OP = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  if new.status not in ('Waiting for Parts','Check in Progress','Work in Progress','Completed','Done') then return new; end if;

  v_done := new.status in ('Completed','Done');

  update public.vehicle_visits
  set vehicle_status = case when v_done then 'Completed' else new.status end,
      vehicle_status_updated_at = now(),
      open_reason = case when new.status = 'Waiting for Parts'
        then nullif(trim(coalesce(new.remarks, '')), '') else null end,
      repair_started_at = case when new.status in ('Check in Progress','Work in Progress') or v_done
        then coalesce(repair_started_at, new.started_at, now()) else repair_started_at end,
      repair_completed_at = case when v_done
        then coalesce(repair_completed_at, new.completed_at, now()) else repair_completed_at end
  where id = new.source_vehicle_visit_id and status = 'IN';

  if v_done then
    insert into public.maintenance_history (
      maintenance_date, ptc_id, vehicle_number, site_id, source_site,
      work_spare_parts, ref_number, remark, source_sheet, source_file,
      created_by, vehicle_type, work_description
    )
    select
      (coalesce(v.repair_completed_at, new.completed_at, now()) at time zone 'Asia/Dubai')::date,
      v.ptc_id, v.vehicle_type, v.site_id, s.name, v.complaint,
      'VEHICLE-BREAKDOWN:' || v.id::text,
      concat_ws(' | ', 'Breakdown marked ' || new.status || ' by Admin. Vehicle remains IN until Supervisor completes Vehicle OUT.',
        'Original complaint: ' || coalesce(v.complaint, '—')),
      'Vehicle Breakdown', 'PTC Garage App', coalesce(v.received_by, new.created_by),
      v.vehicle_type, coalesce(nullif(v.final_work_description,''), v.complaint)
    from public.vehicle_visits v
    left join public.sites s on s.id = v.site_id
    where v.id = new.source_vehicle_visit_id
    on conflict (ref_number) where source_sheet = 'Vehicle Breakdown' and ref_number is not null do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists breakdown_job_sync_vehicle_visit on public.breakdown_jobs;
create trigger breakdown_job_sync_vehicle_visit
after insert or update of status on public.breakdown_jobs
for each row execute function public.sync_breakdown_job_to_vehicle_visit();

create or replace function public.require_completed_breakdown_before_vehicle_out()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if old.status = 'IN' and new.status = 'OUT'
     and lower(coalesce(new.purpose_of_visit, '')) like '%breakdown%'
     and not exists (
       select 1 from public.breakdown_jobs b
       where b.source_vehicle_visit_id = new.id and b.status in ('Completed','Done')
     ) then
    raise exception 'Admin must mark this breakdown Completed before Vehicle OUT.';
  end if;
  return new;
end;
$$;

update public.breakdown_jobs b
set status = case
  when v.vehicle_status in ('Waiting for Parts','Check in Progress','Work in Progress','Completed','Done')
    then v.vehicle_status else b.status end
from public.vehicle_visits v
where b.source_vehicle_visit_id = v.id
  and b.status is distinct from case
    when v.vehicle_status in ('Waiting for Parts','Check in Progress','Work in Progress','Completed','Done')
      then v.vehicle_status else b.status end;
