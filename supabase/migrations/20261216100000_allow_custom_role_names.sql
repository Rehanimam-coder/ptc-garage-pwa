-- Permit Admin-created custom role keys while keeping role names constrained.
-- Existing built-in role values remain valid and unchanged.
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  drop constraint if exists profiles_role_format_check;

alter table public.profiles
  add constraint profiles_role_format_check
  check (role ~ '^[a-z][a-z0-9_]{2,31}$');

comment on column public.profiles.role is
  'Built-in or Admin-created custom role key. Custom roles receive no default module permissions; Admin must explicitly grant per-user permissions.';
