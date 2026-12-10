alter table public.maintenance_history
  add column if not exists vehicle_visit_id uuid null
  references public.vehicle_visits(id) on delete set null;

create index if not exists maintenance_history_vehicle_visit_id_idx
  on public.maintenance_history(vehicle_visit_id);
