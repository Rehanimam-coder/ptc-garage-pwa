-- Per-user module permissions foundation. Existing profile.role remains the
-- internal compatibility role; role_label is display-only and may be custom text.
alter table public.profiles
  add column if not exists role_label text;

create table if not exists public.user_module_permissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  module_key text not null,
  can_view boolean not null default false,
  can_add boolean not null default false,
  can_edit boolean not null default false,
  can_delete boolean not null default false,
  allowed_site_ids uuid[] not null default '{}'::uuid[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint user_module_permissions_user_module_unique unique(user_id,module_key),
  constraint user_module_permissions_module_key_nonempty check (length(trim(module_key)) between 1 and 100)
);

create index if not exists user_module_permissions_user_idx
  on public.user_module_permissions(user_id);

alter table public.user_module_permissions enable row level security;

drop policy if exists user_module_permissions_admin_all on public.user_module_permissions;
create policy user_module_permissions_admin_all
  on public.user_module_permissions
  for all to authenticated
  using (public.current_app_role() = 'admin')
  with check (public.current_app_role() = 'admin');

create or replace function public.has_module_permission(
  p_module_key text,
  p_action text,
  p_site_id uuid default null
) returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select case
    when auth.uid() is null then false
    when public.current_app_role() = 'admin' then true
    else exists (
      select 1
      from public.user_module_permissions ump
      where ump.user_id = auth.uid()
        and ump.module_key = p_module_key
        and case lower(p_action)
          when 'view' then ump.can_view
          when 'add' then ump.can_add
          when 'edit' then ump.can_edit
          when 'delete' then ump.can_delete
          else false
        end
        and (
          p_site_id is null
          or p_site_id = any(ump.allowed_site_ids)
        )
    )
  end;
$$;

revoke all on function public.has_module_permission(text,text,uuid) from public;
grant execute on function public.has_module_permission(text,text,uuid) to authenticated;

create or replace function public.set_user_module_permission_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  new.updated_by = auth.uid();
  return new;
end;
$$;

drop trigger if exists user_module_permissions_updated_at on public.user_module_permissions;
create trigger user_module_permissions_updated_at
before update on public.user_module_permissions
for each row execute function public.set_user_module_permission_updated_at();

comment on column public.profiles.role_label is
  'Admin-editable display label; profiles.role remains the internal authorization compatibility role.';
comment on table public.user_module_permissions is
  'Per-user module CRUD grants. allowed_site_ids explicitly scopes site-bound access; an empty list grants no site-bound rows.';

create or replace function public.admin_save_user_access(
  p_user_id uuid,
  p_role_label text,
  p_permissions jsonb
) returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles
    where user_id = auth.uid() and is_active = true and role = 'admin'
  ) then
    raise exception 'Only an active Admin can manage user access' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.profiles
    where user_id = p_user_id and is_active = true and role <> 'admin'
  ) then
    raise exception 'Target user is unavailable or protected' using errcode = '22023';
  end if;

  if p_role_label is not null and length(trim(p_role_label)) > 80 then
    raise exception 'Role label must be 80 characters or fewer' using errcode = '22023';
  end if;

  if p_permissions is null or jsonb_typeof(p_permissions) <> 'array' then
    raise exception 'Permissions must be a JSON array' using errcode = '22023';
  end if;

  update public.profiles
  set role_label = nullif(trim(p_role_label), '')
  where user_id = p_user_id;

  delete from public.user_module_permissions where user_id = p_user_id;

  insert into public.user_module_permissions (
    user_id, module_key, can_view, can_add, can_edit, can_delete, allowed_site_ids, updated_by
  )
  select
    p_user_id, x.module_key, coalesce(x.can_view,false), coalesce(x.can_add,false),
    coalesce(x.can_edit,false), coalesce(x.can_delete,false),
    coalesce(x.allowed_site_ids, '{}'::uuid[]), auth.uid()
  from jsonb_to_recordset(p_permissions) as x(
    module_key text, can_view boolean, can_add boolean, can_edit boolean,
    can_delete boolean, allowed_site_ids uuid[]
  )
  where length(trim(coalesce(x.module_key,''))) between 1 and 100
    and (coalesce(x.can_view,false) or coalesce(x.can_add,false)
      or coalesce(x.can_edit,false) or coalesce(x.can_delete,false));
end;
$$;

revoke all on function public.admin_save_user_access(uuid,text,jsonb) from public;
grant execute on function public.admin_save_user_access(uuid,text,jsonb) to authenticated;
