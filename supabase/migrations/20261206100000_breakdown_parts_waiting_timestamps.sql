-- Capture each Waiting for Parts cycle and calculate its duration from the exact status-change timestamps.
-- Existing timestamp columns are reused; no existing records are rewritten.
create or replace function public.set_breakdown_job_status_timestamps()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'Waiting for Parts' then
      new.parts_ordered_at := coalesce(new.parts_ordered_at, now());
      new.parts_received_at := null;
    elsif new.status = 'Parts Received' then
      new.parts_ordered_at := coalesce(new.parts_ordered_at, now());
      new.parts_received_at := coalesce(new.parts_received_at, now());
    end if;
  elsif new.status is distinct from old.status then
    if new.status = 'Waiting for Parts' then
      -- Start a fresh waiting period every time the job enters this status.
      new.parts_ordered_at := now();
      new.parts_received_at := null;
    elsif new.status = 'Parts Received' then
      -- Stop the current waiting period at the moment parts are marked received.
      new.parts_received_at := now();
      new.parts_ordered_at := coalesce(old.parts_ordered_at, now());
    end if;
  end if;

  if new.status in ('Check in Progress','Work in Progress') then
    new.started_at := coalesce(new.started_at, now());
  elsif new.status in ('Completed','Done') then
    new.started_at := coalesce(new.started_at, now());
    new.completed_at := coalesce(new.completed_at, now());
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists breakdown_job_status_timestamps on public.breakdown_jobs;
drop trigger if exists breakdown_jobs_status_timestamps on public.breakdown_jobs;
create trigger breakdown_job_status_timestamps
before insert or update of status on public.breakdown_jobs
for each row execute function public.set_breakdown_job_status_timestamps();
