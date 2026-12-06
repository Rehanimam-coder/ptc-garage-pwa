-- Allow Admin and assigned-site Supervisors to update vehicle repair status.
-- This also permits the breakdown-job sync trigger to update the linked vehicle visit.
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
       and new.site_id = public.current_app_site_id()
     ) then
    raise exception 'Only Admin or the assigned-site Supervisor can change vehicle repair status.';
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
