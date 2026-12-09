
create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce((
    select p.role
    from public.profiles p
    where p.user_id = auth.uid()
      and p.is_active = true
    limit 1
  ), '')
$function$;
