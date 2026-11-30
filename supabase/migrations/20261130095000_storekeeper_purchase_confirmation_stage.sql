-- Add an explicit Store Keeper/Admin confirmation step before purchasing details.
-- Keep partial receipt tracking and derive status from the receipt ledger.
create or replace function public.guard_parts_order_updates()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if public.current_app_role() = 'storekeeper' then
    if old.invoice_number is not null
       and length(trim(old.invoice_number)) > 0
       and old.invoice_cost is not null then
      if new.request_number is distinct from old.request_number
        or new.request_date is distinct from old.request_date
        or new.supplier_company_name is distinct from old.supplier_company_name
        or new.invoice_number is distinct from old.invoice_number
        or new.invoice_date is distinct from old.invoice_date
        or new.invoice_cost is distinct from old.invoice_cost
        or new.invoice_currency is distinct from old.invoice_currency
      then
        raise exception 'This purchasing record is locked after Invoice Number and Total Cost are saved. Contact Admin for corrections.';
      end if;
    end if;

    if new.status is distinct from old.status
       and not (
         old.status = 'ordered'
         and new.status = 'purchased'
         and old.request_number is not null
         and length(trim(old.request_number)) > 0
         and old.request_date is not null
       ) then
      raise exception 'Store Keeper can only confirm a registered Ordered request as Purchased.';
    end if;

    if new.site_id is distinct from old.site_id
      or new.vehicle_visit_id is distinct from old.vehicle_visit_id
      or new.created_by is distinct from old.created_by
      or new.part_name is distinct from old.part_name
      or new.part_number is distinct from old.part_number
      or new.quantity is distinct from old.quantity
      or new.unit is distinct from old.unit
      or new.priority is distinct from old.priority
      or new.notes is distinct from old.notes
      or new.ordered_at is distinct from old.ordered_at
      or new.created_at is distinct from old.created_at
      or ((new.purchased_at is distinct from old.purchased_at or new.purchased_by is distinct from old.purchased_by)
          and not (old.status = 'ordered' and new.status = 'purchased'))
    then
      raise exception 'Store Keeper can update only Request Number, Request Date, purchasing details and confirm an Ordered request.';
    end if;

    if old.status = 'ordered' and new.status = 'purchased' then
      new.purchased_at := coalesce(old.purchased_at, now());
      new.purchased_by := auth.uid();
    elsif (new.invoice_number is not null or new.invoice_date is not null or new.invoice_cost is not null)
       and old.purchased_at is null then
      new.purchased_at := now();
      new.purchased_by := auth.uid();
    end if;
  end if;

  if old.status = 'ordered' and new.status = 'purchased' and new.purchased_at is null then
    new.purchased_at := now();
    new.purchased_by := auth.uid();
  end if;

  if public.current_app_role() = 'supervisor' then
    if pg_trigger_depth() <= 1 then
      if new is distinct from old then
        raise exception 'Supervisors can create parts requests and confirm physical receipts; only Admin or Store Keeper can update purchasing details.';
      end if;
    elsif (to_jsonb(new) - 'status' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at') then
      raise exception 'Receipt processing may update only the parts order status.';
    end if;
  end if;

  return new;
end;
$function$;

create or replace function public.sync_parts_order_receipt_status()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  target_order_id uuid;
  ordered_qty numeric;
  received_qty numeric;
  invoice text;
  purchase_confirmed_at timestamptz;
begin
  if tg_op = 'DELETE' then
    target_order_id := old.order_id;
  else
    target_order_id := new.order_id;
  end if;

  select quantity, invoice_number, purchased_at
    into ordered_qty, invoice, purchase_confirmed_at
  from public.parts_orders
  where id = target_order_id;

  if ordered_qty is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  select coalesce(sum(quantity_received), 0)
    into received_qty
  from public.parts_receipts
  where order_id = target_order_id;

  if tg_op <> 'DELETE' and received_qty > ordered_qty then
    raise exception 'Total received quantity (%) exceeds ordered quantity (%) for this parts order.', received_qty, ordered_qty;
  end if;

  update public.parts_orders
  set status = case
    when received_qty >= ordered_qty then 'received'
    when received_qty > 0 then 'partially_received'
    when purchase_confirmed_at is not null or (invoice is not null and length(trim(invoice)) > 0) then 'purchased'
    else 'ordered'
  end
  where id = target_order_id;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$function$;