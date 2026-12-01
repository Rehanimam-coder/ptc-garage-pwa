-- Allow both Admin and assigned-site Supervisors to manage the Breakdown Register.
-- Add the parts timestamps used by the user's existing Breakdown spreadsheet.
alter table public.breakdown_jobs
  add column if not exists parts_ordered_at timestamptz,
  add column if not exists parts_received_at timestamptz;

alter table public.breakdown_jobs drop constraint if exists breakdown_jobs_status_check;
alter table public.breakdown_jobs add constraint breakdown_jobs_status_check
check (status = any (array[
  'Open','In Progress','Detecting the issue','Waiting for Parts','Parts Received',
  'Check in Progress','Work in Progress','Sent service center','Send outside garage',
  'Need to send service center','Under Investigation','Completed','Done','Cancelled'
]::text[]));

drop policy if exists breakdown_jobs_admin_update on public.breakdown_jobs;
create policy breakdown_jobs_admin_update on public.breakdown_jobs
for update to authenticated
using (current_app_role() = 'admin')
with check (current_app_role() = 'admin');

drop policy if exists breakdown_jobs_supervisor_update on public.breakdown_jobs;
create policy breakdown_jobs_supervisor_update on public.breakdown_jobs
for update to authenticated
using (current_app_role() = 'supervisor' and site_id = current_app_site_id())
with check (current_app_role() = 'supervisor' and site_id = current_app_site_id());

drop policy if exists breakdown_jobs_insert on public.breakdown_jobs;
create policy breakdown_jobs_insert on public.breakdown_jobs
for insert to authenticated
with check (
  current_app_role() = 'admin'
  or (
    current_app_role() = 'supervisor'
    and site_id = current_app_site_id()
    and created_by = auth.uid()
    and (
      source_vehicle_visit_id is null
      or exists (
        select 1 from public.vehicle_visits v
        where v.id = breakdown_jobs.source_vehicle_visit_id
          and v.site_id = current_app_site_id()
          and v.received_by = auth.uid()
          and lower(coalesce(v.purpose_of_visit,'')) like '%breakdown%'
      )
    )
  )
);

create or replace function public.set_breakdown_job_status_timestamps()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.status in ('Check in Progress','Work in Progress') then
    new.started_at := coalesce(new.started_at, now());
  elsif new.status = 'Waiting for Parts' then
    new.parts_ordered_at := coalesce(new.parts_ordered_at, now());
  elsif new.status = 'Parts Received' then
    new.parts_received_at := coalesce(new.parts_received_at, now());
  elsif new.status in ('Completed','Done') then
    new.started_at := coalesce(new.started_at, now());
    new.completed_at := coalesce(new.completed_at, now());
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists breakdown_jobs_status_timestamps on public.breakdown_jobs;
drop trigger if exists breakdown_job_status_timestamps on public.breakdown_jobs;
create trigger breakdown_job_status_timestamps
before insert or update of status on public.breakdown_jobs
for each row execute function public.set_breakdown_job_status_timestamps();

create or replace function public.sync_breakdown_job_to_vehicle_visit()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  v_done boolean;
begin
  if TG_OP = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  v_done := new.status in ('Completed','Done');

  if new.source_vehicle_visit_id is not null then
    update public.vehicle_visits
    set vehicle_status = case when v_done then 'Completed' else new.status end,
        vehicle_status_updated_at = now(),
        open_reason = case when new.status = 'Waiting for Parts'
          then nullif(trim(coalesce(new.remarks, '')), '') else open_reason end,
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
        concat_ws(' | ', 'Breakdown marked ' || new.status || '. Vehicle remains IN until Supervisor completes Vehicle OUT.',
          'Original complaint: ' || coalesce(v.complaint, '—')),
        'Vehicle Breakdown', 'PTC Garage App', coalesce(v.received_by, new.created_by),
        v.vehicle_type, coalesce(nullif(v.final_work_description,''), v.complaint)
      from public.vehicle_visits v
      left join public.sites s on s.id = v.site_id
      where v.id = new.source_vehicle_visit_id
      on conflict (ref_number) where source_sheet = 'Vehicle Breakdown' and ref_number is not null do nothing;
    end if;
  elsif v_done then
    insert into public.maintenance_history (
      maintenance_date, ptc_id, vehicle_number, site_id, source_site,
      work_spare_parts, ref_number, remark, source_sheet, source_file,
      created_by, vehicle_type, work_description
    )
    select
      (coalesce(new.completed_at, now()) at time zone 'Asia/Dubai')::date,
      new.ptc_id, new.vehicle_type, new.site_id, s.name, new.complaint,
      'BREAKDOWN-JOB:' || new.id::text,
      concat_ws(' | ', 'Standalone breakdown marked ' || new.status || '.', nullif(trim(new.remarks),'')),
      'Vehicle Breakdown', 'PTC Garage App', new.created_by,
      new.vehicle_type, new.complaint
    from public.sites s where s.id = new.site_id
    on conflict (ref_number) where source_sheet = 'Vehicle Breakdown' and ref_number is not null do nothing;
  end if;
  return new;
end;
$$;
