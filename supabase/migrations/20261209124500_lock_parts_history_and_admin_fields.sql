
drop policy if exists general_store_item_history_admin_delete on public.general_store_item_history;

create or replace function public.guard_parts_order_updates()
returns trigger language plpgsql set search_path=''
as $function$
begin
  if public.current_app_role() = 'admin' then
    if new.status is distinct from old.status then
      raise exception 'Admin cannot manually change the order status. Request registration moves it automatically.';
    end if;
    if (to_jsonb(new) - array['request_number','request_date','supplier_company_name','invoice_number','invoice_date','invoice_cost','invoice_currency','updated_at'])
       is distinct from
       (to_jsonb(old) - array['request_number','request_date','supplier_company_name','invoice_number','invoice_date','invoice_cost','invoice_currency','updated_at']) then
      raise exception 'Admin may update only Request Number, Request Date and invoice details in the parts workflow.';
    end if;
    if old.status = 'ordered' and nullif(trim(new.request_number), '') is not null and new.request_date is not null then
      new.status := 'purchased';
      new.purchased_at := coalesce(old.purchased_at, now());
      new.purchased_by := auth.uid();
    end if;
  end if;
  if public.current_app_role() = 'supervisor' then
    if pg_trigger_depth() <= 1 then
      if new is distinct from old then
        raise exception 'Supervisors create parts requests and confirm physical receipts; purchasing details are Admin-only.';
      end if;
    elsif (to_jsonb(new) - 'status' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at') then
      raise exception 'Receipt processing may update only the parts order status.';
    end if;
  end if;
  return new;
end;
$function$;
