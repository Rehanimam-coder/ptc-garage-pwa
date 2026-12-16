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


-- Central permission predicate used by restrictive RLS policies.
-- Existing role/site policies remain in force; this adds a per-user ceiling.
create or replace function public.user_has_module_permission(
  p_module_key text,
  p_action text
)
returns boolean
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select case
    when public.current_app_role() = 'admin' then true
    else coalesce((
      select case p_action
        when 'view' then can_view
        when 'add' then can_add
        when 'edit' then can_edit
        when 'delete' then can_delete
        else false
      end
      from public.user_module_permissions
      where user_id = (select auth.uid())
        and module_key = p_module_key
    ), case public.current_app_role()
      when 'supervisor' then
        case p_action
          when 'view' then p_module_key = any(array['vehicle-in','vehicle-out','vehicle-in-history','vehicle-out-history','parts-order','orders','parts-receive','receipts','general-stores','my-profile','help-guide'])
          when 'add' then p_module_key = any(array['vehicle-in','parts-order','parts-receive','general-stores'])
          when 'edit' then p_module_key = any(array['vehicle-out','vehicle-in-history','orders','general-stores'])
          when 'delete' then p_module_key = 'general-stores'
          else false
        end
      when 'manager' then
        case p_action
          when 'view' then p_module_key = any(array['manager-dashboard','notifications','my-profile','help-guide'])
          when 'edit' then p_module_key = any(array['notifications','my-profile'])
          else false
        end
      when 'project_manager' then
        case p_action
          when 'view' then p_module_key = any(array['breakdowns','ptc-assets','private-chat','tasks-projects','notifications'])
          when 'add' then p_module_key = any(array['ptc-assets','private-chat','tasks-projects'])
          when 'edit' then p_module_key = any(array['ptc-assets','tasks-projects','notifications'])
          when 'delete' then p_module_key = any(array['private-chat','tasks-projects'])
          else false
        end
      else false
    end)
  end;
$$;

grant select, insert, update, delete on public.user_module_permissions to authenticated;
revoke all on function public.user_has_module_permission(text, text) from public, anon;
grant execute on function public.user_has_module_permission(text, text) to authenticated;

-- Vehicle operations. Keep the existing site-assignment policies as the
-- permissive boundary; these restrictive policies apply each user's toggles.
drop policy if exists ump_vehicle_visits_select on public.vehicle_visits;
create policy ump_vehicle_visits_select on public.vehicle_visits as restrictive
  for select to authenticated using (
    public.user_has_module_permission('vehicle-in','view')
    or public.user_has_module_permission('vehicle-out','view')
    or public.user_has_module_permission('vehicle-in-history','view')
    or public.user_has_module_permission('vehicle-out-history','view')
  );
drop policy if exists ump_vehicle_visits_insert on public.vehicle_visits;
create policy ump_vehicle_visits_insert on public.vehicle_visits as restrictive
  for insert to authenticated with check (public.user_has_module_permission('vehicle-in','add'));
drop policy if exists ump_vehicle_visits_update on public.vehicle_visits;
create policy ump_vehicle_visits_update on public.vehicle_visits as restrictive
  for update to authenticated
  using (
    public.user_has_module_permission('vehicle-in','edit')
    or public.user_has_module_permission('vehicle-out','edit')
    or public.user_has_module_permission('vehicle-in-history','edit')
    or public.user_has_module_permission('vehicle-out-history','edit')
  )
  with check (
    public.user_has_module_permission('vehicle-in','edit')
    or public.user_has_module_permission('vehicle-out','edit')
    or public.user_has_module_permission('vehicle-in-history','edit')
    or public.user_has_module_permission('vehicle-out-history','edit')
  );
drop policy if exists ump_vehicle_visits_delete on public.vehicle_visits;
create policy ump_vehicle_visits_delete on public.vehicle_visits as restrictive
  for delete to authenticated using (
    public.user_has_module_permission('vehicle-in','delete')
    or public.user_has_module_permission('vehicle-out','delete')
  );

-- Breakdowns.
drop policy if exists ump_breakdown_jobs_select on public.breakdown_jobs;
create policy ump_breakdown_jobs_select on public.breakdown_jobs as restrictive
  for select to authenticated using (public.user_has_module_permission('breakdowns','view'));
drop policy if exists ump_breakdown_jobs_insert on public.breakdown_jobs;
create policy ump_breakdown_jobs_insert on public.breakdown_jobs as restrictive
  for insert to authenticated with check (public.user_has_module_permission('breakdowns','add'));
drop policy if exists ump_breakdown_jobs_update on public.breakdown_jobs;
create policy ump_breakdown_jobs_update on public.breakdown_jobs as restrictive
  for update to authenticated using (public.user_has_module_permission('breakdowns','edit'))
  with check (public.user_has_module_permission('breakdowns','edit'));
drop policy if exists ump_breakdown_jobs_delete on public.breakdown_jobs;
create policy ump_breakdown_jobs_delete on public.breakdown_jobs as restrictive
  for delete to authenticated using (public.user_has_module_permission('breakdowns','delete'));

-- Daily and preventive maintenance.
drop policy if exists ump_maintenance_history_select on public.maintenance_history;
create policy ump_maintenance_history_select on public.maintenance_history as restrictive
  for select to authenticated using (
    public.user_has_module_permission('general-maintenance','view')
    or public.user_has_module_permission('maintenance-history','view')
  );
drop policy if exists ump_maintenance_history_insert on public.maintenance_history;
create policy ump_maintenance_history_insert on public.maintenance_history as restrictive
  for insert to authenticated with check (
    public.user_has_module_permission('general-maintenance','add')
    or public.user_has_module_permission('maintenance-history','add')
  );
drop policy if exists ump_maintenance_history_update on public.maintenance_history;
create policy ump_maintenance_history_update on public.maintenance_history as restrictive
  for update to authenticated
  using (
    public.user_has_module_permission('general-maintenance','edit')
    or public.user_has_module_permission('maintenance-history','edit')
  )
  with check (
    public.user_has_module_permission('general-maintenance','edit')
    or public.user_has_module_permission('maintenance-history','edit')
  );
drop policy if exists ump_maintenance_history_delete on public.maintenance_history;
create policy ump_maintenance_history_delete on public.maintenance_history as restrictive
  for delete to authenticated using (
    public.user_has_module_permission('maintenance-history','delete')
  );

drop policy if exists ump_preventive_maintenance_select on public.preventive_maintenance;
create policy ump_preventive_maintenance_select on public.preventive_maintenance as restrictive
  for select to authenticated using (public.user_has_module_permission('maintenance','view'));
drop policy if exists ump_preventive_maintenance_insert on public.preventive_maintenance;
create policy ump_preventive_maintenance_insert on public.preventive_maintenance as restrictive
  for insert to authenticated with check (public.user_has_module_permission('maintenance','add'));
drop policy if exists ump_preventive_maintenance_update on public.preventive_maintenance;
create policy ump_preventive_maintenance_update on public.preventive_maintenance as restrictive
  for update to authenticated using (public.user_has_module_permission('maintenance','edit'))
  with check (public.user_has_module_permission('maintenance','edit'));
drop policy if exists ump_preventive_maintenance_delete on public.preventive_maintenance;
create policy ump_preventive_maintenance_delete on public.preventive_maintenance as restrictive
  for delete to authenticated using (public.user_has_module_permission('maintenance','delete'));

-- Parts ordering and receipts.
drop policy if exists ump_parts_orders_select on public.parts_orders;
create policy ump_parts_orders_select on public.parts_orders as restrictive
  for select to authenticated using (
    public.user_has_module_permission('parts-order','view')
    or public.user_has_module_permission('orders','view')
    or public.user_has_module_permission('new-requests','view')
    or public.user_has_module_permission('parts-purchasing','view')
  );
drop policy if exists ump_parts_orders_insert on public.parts_orders;
create policy ump_parts_orders_insert on public.parts_orders as restrictive
  for insert to authenticated with check (public.user_has_module_permission('parts-order','add'));
drop policy if exists ump_parts_orders_update on public.parts_orders;
create policy ump_parts_orders_update on public.parts_orders as restrictive
  for update to authenticated using (
    public.user_has_module_permission('orders','edit')
    or public.user_has_module_permission('new-requests','edit')
    or public.user_has_module_permission('parts-purchasing','edit')
  )
  with check (
    public.user_has_module_permission('orders','edit')
    or public.user_has_module_permission('new-requests','edit')
    or public.user_has_module_permission('parts-purchasing','edit')
  );
drop policy if exists ump_parts_orders_delete on public.parts_orders;
create policy ump_parts_orders_delete on public.parts_orders as restrictive
  for delete to authenticated using (
    public.user_has_module_permission('parts-order','delete')
    or public.user_has_module_permission('orders','delete')
  );

drop policy if exists ump_parts_receipts_select on public.parts_receipts;
create policy ump_parts_receipts_select on public.parts_receipts as restrictive
  for select to authenticated using (
    public.user_has_module_permission('parts-receive','view')
    or public.user_has_module_permission('receipts','view')
    or public.user_has_module_permission('orders','view')
  );
drop policy if exists ump_parts_receipts_insert on public.parts_receipts;
create policy ump_parts_receipts_insert on public.parts_receipts as restrictive
  for insert to authenticated with check (public.user_has_module_permission('parts-receive','add'));
drop policy if exists ump_parts_receipts_update on public.parts_receipts;
create policy ump_parts_receipts_update on public.parts_receipts as restrictive
  for update to authenticated using (public.user_has_module_permission('parts-receive','edit'))
  with check (public.user_has_module_permission('parts-receive','edit'));
drop policy if exists ump_parts_receipts_delete on public.parts_receipts;
create policy ump_parts_receipts_delete on public.parts_receipts as restrictive
  for delete to authenticated using (public.user_has_module_permission('parts-receive','delete'));

-- General stores and its immutable change history.
drop policy if exists ump_general_store_items_select on public.general_store_items;
create policy ump_general_store_items_select on public.general_store_items as restrictive
  for select to authenticated using (public.user_has_module_permission('general-stores','view'));
drop policy if exists ump_general_store_items_insert on public.general_store_items;
create policy ump_general_store_items_insert on public.general_store_items as restrictive
  for insert to authenticated with check (public.user_has_module_permission('general-stores','add'));
drop policy if exists ump_general_store_items_update on public.general_store_items;
create policy ump_general_store_items_update on public.general_store_items as restrictive
  for update to authenticated using (public.user_has_module_permission('general-stores','edit'))
  with check (public.user_has_module_permission('general-stores','edit'));
drop policy if exists ump_general_store_items_delete on public.general_store_items;
create policy ump_general_store_items_delete on public.general_store_items as restrictive
  for delete to authenticated using (public.user_has_module_permission('general-stores','delete'));

drop policy if exists ump_general_store_item_history_select on public.general_store_item_history;
create policy ump_general_store_item_history_select on public.general_store_item_history as restrictive
  for select to authenticated using (public.user_has_module_permission('general-stores','view'));

-- Project manager modules and private messages.
drop policy if exists ump_ptc_assets_select on public.ptc_assets;
create policy ump_ptc_assets_select on public.ptc_assets as restrictive
  for select to authenticated using (public.user_has_module_permission('ptc-assets','view'));
drop policy if exists ump_ptc_assets_insert on public.ptc_assets;
create policy ump_ptc_assets_insert on public.ptc_assets as restrictive
  for insert to authenticated with check (public.user_has_module_permission('ptc-assets','add'));
drop policy if exists ump_ptc_assets_update on public.ptc_assets;
create policy ump_ptc_assets_update on public.ptc_assets as restrictive
  for update to authenticated using (public.user_has_module_permission('ptc-assets','edit'))
  with check (public.user_has_module_permission('ptc-assets','edit'));
drop policy if exists ump_ptc_assets_delete on public.ptc_assets;
create policy ump_ptc_assets_delete on public.ptc_assets as restrictive
  for delete to authenticated using (public.user_has_module_permission('ptc-assets','delete'));

drop policy if exists ump_tasks_projects_select on public.tasks_projects;
create policy ump_tasks_projects_select on public.tasks_projects as restrictive
  for select to authenticated using (public.user_has_module_permission('tasks-projects','view'));
drop policy if exists ump_tasks_projects_insert on public.tasks_projects;
create policy ump_tasks_projects_insert on public.tasks_projects as restrictive
  for insert to authenticated with check (public.user_has_module_permission('tasks-projects','add'));
drop policy if exists ump_tasks_projects_update on public.tasks_projects;
create policy ump_tasks_projects_update on public.tasks_projects as restrictive
  for update to authenticated using (public.user_has_module_permission('tasks-projects','edit'))
  with check (public.user_has_module_permission('tasks-projects','edit'));
drop policy if exists ump_tasks_projects_delete on public.tasks_projects;
create policy ump_tasks_projects_delete on public.tasks_projects as restrictive
  for delete to authenticated using (public.user_has_module_permission('tasks-projects','delete'));

drop policy if exists ump_private_messages_select on public.private_messages;
create policy ump_private_messages_select on public.private_messages as restrictive
  for select to authenticated using (public.user_has_module_permission('private-chat','view'));
drop policy if exists ump_private_messages_insert on public.private_messages;
create policy ump_private_messages_insert on public.private_messages as restrictive
  for insert to authenticated with check (public.user_has_module_permission('private-chat','add'));
drop policy if exists ump_private_messages_update on public.private_messages;
create policy ump_private_messages_update on public.private_messages as restrictive
  for update to authenticated using (public.user_has_module_permission('private-chat','edit'))
  with check (public.user_has_module_permission('private-chat','edit'));
drop policy if exists ump_private_messages_delete on public.private_messages;
create policy ump_private_messages_delete on public.private_messages as restrictive
  for delete to authenticated using (public.user_has_module_permission('private-chat','delete'));

-- Notifications are user-scoped by the existing permissive policies.
drop policy if exists ump_notifications_select on public.notifications;
create policy ump_notifications_select on public.notifications as restrictive
  for select to authenticated using (public.user_has_module_permission('notifications','view'));
drop policy if exists ump_notifications_update on public.notifications;
create policy ump_notifications_update on public.notifications as restrictive
  for update to authenticated using (public.user_has_module_permission('notifications','edit'))
  with check (public.user_has_module_permission('notifications','edit'));

-- Petty cash remains Admin-only through its existing role policies; these
-- additional checks apply when the module is explicitly enabled for Admin.
drop policy if exists ump_petty_cash_expenses_select on public.petty_cash_expenses;
create policy ump_petty_cash_expenses_select on public.petty_cash_expenses as restrictive
  for select to authenticated using (public.user_has_module_permission('petty-cash','view'));
drop policy if exists ump_petty_cash_expenses_insert on public.petty_cash_expenses;
create policy ump_petty_cash_expenses_insert on public.petty_cash_expenses as restrictive
  for insert to authenticated with check (public.user_has_module_permission('petty-cash','add'));
drop policy if exists ump_petty_cash_expenses_update on public.petty_cash_expenses;
create policy ump_petty_cash_expenses_update on public.petty_cash_expenses as restrictive
  for update to authenticated using (public.user_has_module_permission('petty-cash','edit'))
  with check (public.user_has_module_permission('petty-cash','edit'));
drop policy if exists ump_petty_cash_expenses_delete on public.petty_cash_expenses;
create policy ump_petty_cash_expenses_delete on public.petty_cash_expenses as restrictive
  for delete to authenticated using (public.user_has_module_permission('petty-cash','delete'));

drop policy if exists ump_petty_cash_receipts_select on public.petty_cash_receipts;
create policy ump_petty_cash_receipts_select on public.petty_cash_receipts as restrictive
  for select to authenticated using (public.user_has_module_permission('petty-cash','view'));
drop policy if exists ump_petty_cash_receipts_insert on public.petty_cash_receipts;
create policy ump_petty_cash_receipts_insert on public.petty_cash_receipts as restrictive
  for insert to authenticated with check (public.user_has_module_permission('petty-cash','add'));
drop policy if exists ump_petty_cash_receipts_update on public.petty_cash_receipts;
create policy ump_petty_cash_receipts_update on public.petty_cash_receipts as restrictive
  for update to authenticated using (public.user_has_module_permission('petty-cash','edit'))
  with check (public.user_has_module_permission('petty-cash','edit'));
drop policy if exists ump_petty_cash_receipts_delete on public.petty_cash_receipts;
create policy ump_petty_cash_receipts_delete on public.petty_cash_receipts as restrictive
  for delete to authenticated using (public.user_has_module_permission('petty-cash','delete'));

drop policy if exists ump_petty_cash_handovers_select on public.petty_cash_handovers;
create policy ump_petty_cash_handovers_select on public.petty_cash_handovers as restrictive
  for select to authenticated using (public.user_has_module_permission('petty-cash','view'));
drop policy if exists ump_petty_cash_handovers_insert on public.petty_cash_handovers;
create policy ump_petty_cash_handovers_insert on public.petty_cash_handovers as restrictive
  for insert to authenticated with check (public.user_has_module_permission('petty-cash','add'));
drop policy if exists ump_petty_cash_handovers_update on public.petty_cash_handovers;
create policy ump_petty_cash_handovers_update on public.petty_cash_handovers as restrictive
  for update to authenticated using (public.user_has_module_permission('petty-cash','edit'))
  with check (public.user_has_module_permission('petty-cash','edit'));
drop policy if exists ump_petty_cash_handovers_delete on public.petty_cash_handovers;
create policy ump_petty_cash_handovers_delete on public.petty_cash_handovers as restrictive
  for delete to authenticated using (public.user_has_module_permission('petty-cash','delete'));

-- Application settings are Admin-only in the existing role policy layer.
drop policy if exists ump_app_settings_select on public.app_settings;
create policy ump_app_settings_select on public.app_settings as restrictive
  for select to authenticated using (public.user_has_module_permission('settings','view'));
drop policy if exists ump_app_settings_insert on public.app_settings;
create policy ump_app_settings_insert on public.app_settings as restrictive
  for insert to authenticated with check (public.user_has_module_permission('settings','add'));
drop policy if exists ump_app_settings_update on public.app_settings;
create policy ump_app_settings_update on public.app_settings as restrictive
  for update to authenticated using (public.user_has_module_permission('settings','edit'))
  with check (public.user_has_module_permission('settings','edit'));
drop policy if exists ump_app_settings_delete on public.app_settings;
create policy ump_app_settings_delete on public.app_settings as restrictive
  for delete to authenticated using (public.user_has_module_permission('settings','delete'));

comment on function public.user_has_module_permission(text, text) is
  'Checks per-user module/action overrides while preserving existing role and site RLS policies.';


-- History tables follow the visibility of their parent operational modules.
drop policy if exists ump_breakdown_status_history_select on public.breakdown_status_history;
create policy ump_breakdown_status_history_select on public.breakdown_status_history as restrictive
  for select to authenticated using (public.user_has_module_permission('breakdowns','view'));

drop policy if exists ump_vehicle_status_history_select on public.vehicle_status_history;
create policy ump_vehicle_status_history_select on public.vehicle_status_history as restrictive
  for select to authenticated using (
    public.user_has_module_permission('vehicle-in','view')
    or public.user_has_module_permission('vehicle-out','view')
    or public.user_has_module_permission('vehicle-in-history','view')
    or public.user_has_module_permission('vehicle-out-history','view')
  );

-- Private chat attachments must follow the same per-user action rights as messages.
drop policy if exists ump_chat_objects_select on storage.objects;
create policy ump_chat_objects_select on storage.objects as restrictive
  for select to authenticated using (
    bucket_id <> 'chat-attachments'
    or public.user_has_module_permission('private-chat','view')
  );
drop policy if exists ump_chat_objects_insert on storage.objects;
create policy ump_chat_objects_insert on storage.objects as restrictive
  for insert to authenticated with check (
    bucket_id <> 'chat-attachments'
    or public.user_has_module_permission('private-chat','add')
  );
drop policy if exists ump_chat_objects_update on storage.objects;
create policy ump_chat_objects_update on storage.objects as restrictive
  for update to authenticated
  using (bucket_id <> 'chat-attachments' or public.user_has_module_permission('private-chat','edit'))
  with check (bucket_id <> 'chat-attachments' or public.user_has_module_permission('private-chat','edit'));
drop policy if exists ump_chat_objects_delete on storage.objects;
create policy ump_chat_objects_delete on storage.objects as restrictive
  for delete to authenticated using (
    bucket_id <> 'chat-attachments'
    or public.user_has_module_permission('private-chat','delete')
  );

-- PTC asset image uploads and replacements follow the asset module's Add/Edit/Delete rights.
-- The bucket is currently public for display URLs; this does not change its public-read setting.
drop policy if exists ump_ptc_asset_objects_insert on storage.objects;
create policy ump_ptc_asset_objects_insert on storage.objects as restrictive
  for insert to authenticated with check (
    bucket_id <> 'ptc-asset-images'
    or public.user_has_module_permission('ptc-assets','add')
  );
drop policy if exists ump_ptc_asset_objects_update on storage.objects;
create policy ump_ptc_asset_objects_update on storage.objects as restrictive
  for update to authenticated
  using (bucket_id <> 'ptc-asset-images' or public.user_has_module_permission('ptc-assets','edit'))
  with check (bucket_id <> 'ptc-asset-images' or public.user_has_module_permission('ptc-assets','edit'));
drop policy if exists ump_ptc_asset_objects_delete on storage.objects;
create policy ump_ptc_asset_objects_delete on storage.objects as restrictive
  for delete to authenticated using (
    bucket_id <> 'ptc-asset-images'
    or public.user_has_module_permission('ptc-assets','delete')
  );


-- Admin is expected to manage General Stores across all sites. The existing
-- policies only granted write access to assigned-site Supervisors.
drop policy if exists general_store_items_admin_all on public.general_store_items;
create policy general_store_items_admin_all on public.general_store_items
  for all to authenticated
  using (public.current_app_role() = 'admin')
  with check (public.current_app_role() = 'admin');


-- Admin retains full operational control over parts orders and receipts.
drop policy if exists parts_orders_admin_all on public.parts_orders;
create policy parts_orders_admin_all on public.parts_orders
  for all to authenticated
  using (public.current_app_role() = 'admin')
  with check (public.current_app_role() = 'admin');

drop policy if exists parts_receipts_admin_all on public.parts_receipts;
create policy parts_receipts_admin_all on public.parts_receipts
  for all to authenticated
  using (public.current_app_role() = 'admin')
  with check (public.current_app_role() = 'admin');
