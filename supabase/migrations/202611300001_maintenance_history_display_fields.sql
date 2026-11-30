alter table public.maintenance_history
  add column if not exists vehicle_type text,
  add column if not exists work_description text,
  add column if not exists parts text,
  add column if not exists driver_name text;

-- Preserve legacy values while moving the display to the new field names.
update public.maintenance_history
set vehicle_type = coalesce(vehicle_type, vehicle_number),
    work_description = coalesce(work_description, work_spare_parts);

