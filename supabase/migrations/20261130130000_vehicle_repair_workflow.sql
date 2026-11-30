-- Extend vehicle visits into the end-to-end repair workflow.
-- This migration is committed to the preview branch only and is not applied to Supabase.

alter table public.vehicle_visits
  add column if not exists vehicle_status text not null default 'Check In Progress',
  add column if not exists vehicle_status_updated_at timestamptz not null default now(),
  add column if not exists open_reason text,
  add column if not exists repair_started_at timestamptz,
  add column if not exists repair_completed_at timestamptz,
  add column if not exists parts_used text,
  add column if not exists final_work_description text,
  add column if not exists work_completed_by text,
  add column if not exists driver_handover_confirmed boolean not null default false,
  add column if not exists driver_name text;

update public.vehicle_visits
set vehicle_status = case when status = 'OUT' then 'Complete' else 'Check In Progress' end,
    vehicle_status_updated_at = coalesce(out_at, in_at, created_at, now())
where vehicle_status is null
   or vehicle_status = 'Check In Progress';

alter table public.vehicle_visits
  alter column vehicle_status set default 'Check In Progress',
  alter column vehicle_status_updated_at set default now();

alter table public.vehicle_visits
  drop constraint if exists vehicle_visits_vehicle_status_check;


create table if not exists public.vehicle_status_history (
  id uuid primary key default gen_random_uuid(),
  vehicle_visit_id uuid not null references public.vehicle_visits(id) on delete cascade,
  site_id uuid not null references public.sites(id) on delete cascade,
  vehicle_status text not null,
  reason text,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now()
);

create index if not exists vehicle_status_history_visit_changed_idx
  on public.vehicle_status_history(vehicle_visit_id, changed_at desc);
create index if not exists vehicle_visits_vehicle_status_site_idx
  on public.vehicle_visits(site_id, vehicle_status, in_at desc);

alter table public.vehicle_status_history enable row level security;
grant select, insert on public.vehicle_status_history to authenticated;

drop policy if exists vehicle_status_history_read on public.vehicle_status_history;
create policy vehicle_status_history_read
  on public.vehicle_status_history for select to authenticated
  using (
    public.current_app_role() in ('admin', 'manager')
    or (public.current_app_role() = 'supervisor' and site_id = (select public.current_app_site_id()))
  );

drop policy if exists vehicle_status_history_insert on public.vehicle_status_history;
create policy vehicle_status_history_insert
  on public.vehicle_status_history for insert to authenticated
  with check (
    changed_by = (select auth.uid())
    and (
      public.current_app_role() = 'admin'
      or (public.current_app_role() = 'supervisor' and site_id = (select public.current_app_site_id()))
    )
  );

create or replace function public.log_vehicle_status_history()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE'
     and (new.vehicle_status is distinct from old.vehicle_status
          or new.open_reason is distinct from old.open_reason)
     and public.current_app_role() is distinct from 'admin'
     and not (
       public.current_app_role() = 'supervisor'
       and new.vehicle_status is distinct from old.vehicle_status
       and (
         new.vehicle_status in ('Waiting for Parts', 'Work in Progress')
         or (new.vehicle_status = 'Complete' and old.status = 'IN' and new.status = 'OUT')
       )
     ) then
    raise exception 'Only Admin can manually edit repair status. Supervisors may only trigger standard parts and vehicle-release status changes.';
  end if;

  if tg_op = 'INSERT'
     or new.vehicle_status is distinct from old.vehicle_status
     or new.open_reason is distinct from old.open_reason then
    insert into public.vehicle_status_history (
      vehicle_visit_id, site_id, vehicle_status, reason, changed_by, changed_at
    ) values (
      new.id,
      new.site_id,
      new.vehicle_status,
      nullif(trim(coalesce(new.open_reason, '')), ''),
      coalesce(auth.uid(), new.received_by, new.released_by),
      case
        when tg_op = 'INSERT' then coalesce(new.in_at, now())
        else coalesce(new.vehicle_status_updated_at, now())
      end
    );
  end if;
  return new;
end;
$$;

drop trigger if exists vehicle_visits_log_status on public.vehicle_visits;
create trigger vehicle_visits_log_status
  after insert or update of vehicle_status, open_reason
  on public.vehicle_visits
  for each row execute function public.log_vehicle_status_history();

-- Preserve a starting status entry for existing records without rewriting their operational data.
insert into public.vehicle_status_history (
  vehicle_visit_id, site_id, vehicle_status, reason, changed_by, changed_at
)
select v.id, v.site_id, v.vehicle_status, nullif(trim(coalesce(v.open_reason, '')), ''),
       coalesce(v.released_by, v.received_by), coalesce(v.vehicle_status_updated_at, v.in_at, now())
from public.vehicle_visits v
where not exists (
  select 1 from public.vehicle_status_history h where h.vehicle_visit_id = v.id
);
