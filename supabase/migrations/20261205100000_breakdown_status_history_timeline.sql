create table if not exists public.breakdown_status_history (
  id uuid primary key default gen_random_uuid(),
  breakdown_job_id uuid not null references public.breakdown_jobs(id) on delete cascade,
  status text not null,
  changed_at timestamptz not null default now(),
  changed_by uuid references auth.users(id) on delete set null
);

create index if not exists breakdown_status_history_job_changed_idx
  on public.breakdown_status_history (breakdown_job_id, changed_at);

alter table public.breakdown_status_history enable row level security;

grant select on public.breakdown_status_history to authenticated;

drop policy if exists breakdown_status_history_read on public.breakdown_status_history;
create policy breakdown_status_history_read on public.breakdown_status_history
for select to authenticated
using (
  current_app_role() = 'admin'
  or current_app_role() = 'manager'
  or (
    current_app_role() = 'supervisor'
    and exists (
      select 1 from public.breakdown_jobs b
      where b.id = breakdown_job_id
        and b.site_id = current_app_site_id()
    )
  )
);

create or replace function public.capture_breakdown_status_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if nullif(btrim(new.status), '') is not null then
      insert into public.breakdown_status_history (breakdown_job_id, status, changed_by)
      values (new.id, new.status, auth.uid());
    end if;
  elsif new.status is distinct from old.status then
    if nullif(btrim(new.status), '') is not null then
      insert into public.breakdown_status_history (breakdown_job_id, status, changed_by)
      values (new.id, new.status, auth.uid());
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.capture_breakdown_status_history() from public, anon, authenticated;

drop trigger if exists breakdown_status_history_capture on public.breakdown_jobs;
create trigger breakdown_status_history_capture
after insert or update of status on public.breakdown_jobs
for each row execute function public.capture_breakdown_status_history();
