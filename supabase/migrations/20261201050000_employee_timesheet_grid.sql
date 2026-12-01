-- Monthly employee timesheet grid. Existing attendance and employee records remain untouched.
create table if not exists public.employee_timesheet (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employee_directory(id) on delete restrict,
  site_id uuid references public.sites(id) on delete restrict,
  work_date date not null,
  employee_code text,
  employee_name text not null,
  employee_role text,
  working_location text,
  in_time time without time zone,
  lunch_start time without time zone,
  lunch_end time without time zone,
  out_time time without time zone,
  working_hours numeric(7,2) generated always as (
    case when in_time is null or out_time is null then null
    else round(greatest(0, (
      extract(epoch from out_time) - extract(epoch from in_time)
      + case when out_time < in_time then 86400 else 0 end
      - case when lunch_start is not null and lunch_end is not null then
          extract(epoch from lunch_end) - extract(epoch from lunch_start)
          + case when lunch_end < lunch_start then 86400 else 0 end
        else 0 end
    ) / 3600.0)::numeric, 2)
    end
  ) stored,
  remarks text,
  marked_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(employee_id, work_date)
);
create index if not exists employee_timesheet_site_date_idx on public.employee_timesheet(site_id, work_date desc);
create index if not exists employee_timesheet_employee_date_idx on public.employee_timesheet(employee_id, work_date desc);
alter table public.employee_timesheet enable row level security;
drop policy if exists employee_timesheet_read on public.employee_timesheet;
create policy employee_timesheet_read on public.employee_timesheet for select to authenticated
using (
  public.current_app_role()='admin'
  or (
    public.current_app_role()='supervisor'
    and site_id=public.current_app_site_id()
    and exists (select 1 from public.employee_directory e
      where e.id=employee_timesheet.employee_id and e.site_id=public.current_app_site_id()
      and coalesce(e.department,'') not ilike '%preventive maintenance%')
  )
);
drop policy if exists employee_timesheet_insert on public.employee_timesheet;
create policy employee_timesheet_insert on public.employee_timesheet for insert to authenticated
with check (
  marked_by=auth.uid() and (
    public.current_app_role()='admin'
    or (
      public.current_app_role()='supervisor' and site_id=public.current_app_site_id()
      and exists (select 1 from public.employee_directory e
        where e.id=employee_timesheet.employee_id and e.site_id=public.current_app_site_id()
        and coalesce(e.department,'') not ilike '%preventive maintenance%'
        and e.employment_status in ('Active','On Leave'))
    )
  )
);
drop policy if exists employee_timesheet_update on public.employee_timesheet;
create policy employee_timesheet_update on public.employee_timesheet for update to authenticated
using (
  public.current_app_role()='admin'
  or (
    public.current_app_role()='supervisor' and site_id=public.current_app_site_id()
    and exists (select 1 from public.employee_directory e
      where e.id=employee_timesheet.employee_id and e.site_id=public.current_app_site_id()
      and coalesce(e.department,'') not ilike '%preventive maintenance%')
  )
)
with check (
  marked_by=auth.uid() and (
    public.current_app_role()='admin'
    or (
      public.current_app_role()='supervisor' and site_id=public.current_app_site_id()
      and exists (select 1 from public.employee_directory e
        where e.id=employee_timesheet.employee_id and e.site_id=public.current_app_site_id()
        and coalesce(e.department,'') not ilike '%preventive maintenance%')
    )
  )
);
drop policy if exists employee_timesheet_delete on public.employee_timesheet;
create policy employee_timesheet_delete on public.employee_timesheet for delete to authenticated
using (public.current_app_role()='admin');
grant select, insert, update, delete on public.employee_timesheet to authenticated;
create unique index if not exists employee_overtime_employee_date_uidx
  on public.employee_overtime(employee_id, overtime_date);
