-- Link Breakdown Jobs records to their originating Vehicle IN entry.
-- This makes Admin imports traceable and prevents duplicate imports.
alter table public.breakdown_jobs
  add column if not exists source_vehicle_visit_id uuid
  references public.vehicle_visits(id) on delete set null;

create unique index if not exists breakdown_jobs_source_vehicle_visit_uidx
  on public.breakdown_jobs(source_vehicle_visit_id)
  where source_vehicle_visit_id is not null;

comment on column public.breakdown_jobs.source_vehicle_visit_id is
  'Vehicle IN record imported by Admin into Breakdown Jobs; unique to prevent duplicate imports.';
