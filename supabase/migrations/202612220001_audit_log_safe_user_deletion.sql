-- Keep audit history when an Auth user is deleted.
-- During the cascade from auth.users to profiles, auth.uid() can be NULL and
-- the old profile.user_id no longer exists. Never write that stale UUID into
-- audit_logs.user_id; retain the audit event with a NULL actor reference.
create or replace function private.capture_audit_log()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_new jsonb := '{}'::jsonb;
  v_old jsonb := '{}'::jsonb;
  v_actor uuid;
  v_record_id text;
  v_changed text[];
  v_site_id text;
begin
  if tg_op <> 'DELETE' then
    v_new := to_jsonb(new);
  end if;
  if tg_op <> 'INSERT' then
    v_old := to_jsonb(old);
  end if;

  v_actor := auth.uid();
  if v_actor is null then
    v_actor := nullif(coalesce(v_new->>'created_by', v_new->>'user_id', v_old->>'created_by', v_old->>'user_id'), '')::uuid;
  end if;

  if v_actor is not null and not exists (
    select 1 from auth.users where id = v_actor
  ) then
    v_actor := null;
  end if;

  v_record_id := coalesce(v_new->>'id', v_old->>'id', v_new->>'user_id', v_old->>'user_id');
  v_site_id := coalesce(v_new->>'site_id', v_old->>'site_id');

  select coalesce(array_agg(k order by k), array[]::text[])
    into v_changed
  from (
    select key as k from jsonb_each(v_new)
    union
    select key as k from jsonb_each(v_old)
  ) as all_keys
  where v_new -> k is distinct from v_old -> k
    and k not in ('id', 'created_at', 'updated_at', 'created_by', 'user_id');

  if tg_op = 'UPDATE' and coalesce(array_length(v_changed, 1), 0) = 0 then
    return new;
  end if;

  insert into public.audit_logs (user_id, action, module, record_id, details)
  values (
    v_actor,
    lower(tg_op),
    tg_table_name,
    v_record_id,
    jsonb_strip_nulls(jsonb_build_object(
      'changed_fields', to_jsonb(v_changed),
      'site_id', v_site_id,
      'ptc_id', coalesce(v_new->>'ptc_id', v_old->>'ptc_id'),
      'status', coalesce(v_new->>'status', v_old->>'status'),
      'priority', coalesce(v_new->>'priority', v_old->>'priority'),
      'request_number', coalesce(v_new->>'request_number', v_old->>'request_number'),
      'invoice_number', coalesce(v_new->>'invoice_number', v_old->>'invoice_number')
    ))
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;
