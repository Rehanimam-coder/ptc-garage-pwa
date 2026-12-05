-- Reset legacy notifications once, remove the older duplicate parts-order trigger,
-- and keep only the current Dubai calendar day's notifications.
-- Operational records and audit history are not modified.

-- The legacy trigger duplicates events already handled by the smart notification trigger.
drop trigger if exists parts_order_notify_changes on public.parts_orders;

-- Start with a clean notification inbox for every account.
delete from public.notifications;

-- The smart-notification migration already creates this unique index; keep it enforced.
create unique index if not exists notifications_dedupe_key_uidx
  on public.notifications (dedupe_key)
  where dedupe_key is not null;

create or replace function private.cleanup_daily_notifications()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dubai_midnight timestamptz;
begin
  v_dubai_midnight :=
    (date_trunc('day', now() at time zone 'Asia/Dubai')) at time zone 'Asia/Dubai';

  delete from public.notifications
  where created_at < v_dubai_midnight;
end;
$$;

revoke all on function private.cleanup_daily_notifications() from public, anon, authenticated;

-- Dubai is UTC+4: 20:00 UTC is midnight at the start of the next Dubai day.
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

select cron.unschedule(jobid)
from cron.job
where jobname = 'ptc-garage-daily-notification-reset';

select cron.schedule(
  'ptc-garage-daily-notification-reset',
  '0 20 * * *',
  'select private.cleanup_daily_notifications();'
);
