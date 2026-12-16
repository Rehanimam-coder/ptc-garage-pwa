create table if not exists public.user_module_permissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  module_key text not null,
  can_view boolean not null default false,
  can_add boolean not null default false,
  can_edit boolean not null default false,
  can_delete boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(user_id),
  constraint user_module_permissions_user_module_unique unique (user_id, module_key),
  constraint user_module_permissions_module_key_check check (module_key ~ '^[a-z0-9-]{2,64}$')
);

create index if not exists user_module_permissions_user_idx
  on public.user_module_permissions(user_id);

alter table public.user_module_permissions enable row level security;

drop policy if exists user_module_permissions_admin_select on public.user_module_permissions;
create policy user_module_permissions_admin_select
  on public.user_module_permissions for select
  using (public.current_app_role() = 'admin');

-- Authenticated users may read only their own overrides so the app can apply
-- the saved navigation and action settings after sign-in.
drop policy if exists user_module_permissions_self_select on public.user_module_permissions;
create policy user_module_permissions_self_select
  on public.user_module_permissions for select
  using (user_id = auth.uid());

drop policy if exists user_module_permissions_admin_insert on public.user_module_permissions;
create policy user_module_permissions_admin_insert
  on public.user_module_permissions for insert
  with check (public.current_app_role() = 'admin');

drop policy if exists user_module_permissions_admin_update on public.user_module_permissions;
create policy user_module_permissions_admin_update
  on public.user_module_permissions for update
  using (public.current_app_role() = 'admin')
  with check (public.current_app_role() = 'admin');

drop policy if exists user_module_permissions_admin_delete on public.user_module_permissions;
create policy user_module_permissions_admin_delete
  on public.user_module_permissions for delete
  using (public.current_app_role() = 'admin');

comment on table public.user_module_permissions is
  'Per-user module and action overrides managed by Admin. Existing role/site policies remain independently enforced.';
