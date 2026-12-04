alter table public.breakdown_jobs drop constraint if exists breakdown_jobs_status_check;

alter table public.breakdown_jobs
  add constraint breakdown_jobs_status_check
  check (status is not null and length(btrim(status)) > 0);
