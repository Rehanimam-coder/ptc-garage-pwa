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
