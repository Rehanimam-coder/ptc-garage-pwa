-- Attendance and overtime for PTC Garage. All access is enforced by RLS.
create table if not exists public.employee_attendance (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employee_directory(id) on delete restrict,
  site_id uuid references public.sites(id) on delete restrict,
  work_date date not null,
  status text not null check (status in ('Present','Absent','Off Duty','On Leave')),
  remarks text,
  marked_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(employee_id, work_date)
);
create index if not exists employee_attendance_site_date_idx on public.employee_attendance(site_id,work_date desc);
create table if not exists public.employee_overtime (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employee_directory(id) on delete restrict,
  site_id uuid references public.sites(id) on delete restrict,
  overtime_date date not null,
  hours numeric(6,2) not null check (hours > 0 and hours <= 24),
  remarks text,
  entered_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists employee_overtime_date_idx on public.employee_overtime(overtime_date desc);
create index if not exists employee_overtime_employee_idx on public.employee_overtime(employee_id,overtime_date desc);
alter table public.employee_attendance enable row level security;
alter table public.employee_overtime enable row level security;
drop policy if exists employee_attendance_read on public.employee_attendance;
create policy employee_attendance_read on public.employee_attendance for select to authenticated
using (
  public.current_app_role()='admin'
  or (
    public.current_app_role()='supervisor'
    and site_id=public.current_app_site_id()
    and exists (
      select 1 from public.employee_directory e
      where e.id=employee_attendance.employee_id
        and e.site_id=public.current_app_site_id()
        and coalesce(e.department,'') not ilike '%preventive maintenance%'
    )
  )
);
drop policy if exists employee_attendance_insert on public.employee_attendance;
create policy employee_attendance_insert on public.employee_attendance for insert to authenticated
with check (
  marked_by=auth.uid()
  and (
    public.current_app_role()='admin'
    or (
      public.current_app_role()='supervisor'
      and site_id=public.current_app_site_id()
      and exists (
        select 1 from public.employee_directory e
        where e.id=employee_attendance.employee_id
          and e.site_id=public.current_app_site_id()
          and coalesce(e.department,'') not ilike '%preventive maintenance%'
          and e.employment_status in ('Active','On Leave')
      )
    )
  )
);
drop policy if exists employee_attendance_update on public.employee_attendance;
create policy employee_attendance_update on public.employee_attendance for update to authenticated
using (
  public.current_app_role()='admin'
  or (
    public.current_app_role()='supervisor'
    and site_id=public.current_app_site_id()
    and exists (
      select 1 from public.employee_directory e
      where e.id=employee_attendance.employee_id
        and e.site_id=public.current_app_site_id()
        and coalesce(e.department,'') not ilike '%preventive maintenance%'
    )
  )
)
with check (
  marked_by=auth.uid()
  and (
    public.current_app_role()='admin'
    or (
      public.current_app_role()='supervisor'
      and site_id=public.current_app_site_id()
      and exists (
        select 1 from public.employee_directory e
        where e.id=employee_attendance.employee_id
          and e.site_id=public.current_app_site_id()
          and coalesce(e.department,'') not ilike '%preventive maintenance%'
      )
    )
  )
);
drop policy if exists employee_attendance_delete on public.employee_attendance;
create policy employee_attendance_delete on public.employee_attendance for delete to authenticated
using (public.current_app_role()='admin');
drop policy if exists employee_overtime_admin_all on public.employee_overtime;
create policy employee_overtime_admin_all on public.employee_overtime for all to authenticated
using (public.current_app_role()='admin')
with check (public.current_app_role()='admin' and entered_by=auth.uid());
grant select,insert,update,delete on public.employee_attendance,public.employee_overtime to authenticated;