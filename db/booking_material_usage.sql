
create table public.crm_booking_material_usage (
 booking_id bigint primary key references public.bookings(id) on delete restrict,
 customer_id uuid not null references public.customers(id) on delete restrict,
 technician_id bigint not null references public.technicians(id) on delete restrict,
 state text not null check (state in ('draft','deducted','digital')),
 items jsonb not null check (jsonb_typeof(items)='array' and jsonb_array_length(items) between 1 and 50),
 billing_document_id uuid unique references public.crm_billing_documents(id) on delete restrict,
 recorded_by uuid not null,
 recorded_at timestamptz not null default now(),
 deducted_at timestamptz,
 check ((state='digital')=(billing_document_id is not null)),
 check ((state='draft')=(deducted_at is null))
);
alter table public.crm_booking_material_usage enable row level security;
revoke all on public.crm_booking_material_usage from public,anon,authenticated;
grant select on public.crm_booking_material_usage to authenticated;
create policy "owner reads booking material usage" on public.crm_booking_material_usage for select to authenticated
using (exists(select 1 from public.crm_user_roles r where r.user_id=(select auth.uid()) and r.role='owner'));

create function crm_private.crm_apply_booking_material(p_booking_id bigint)
returns void language plpgsql security definer set search_path='' as $$
declare v public.crm_booking_material_usage%rowtype; line jsonb; qty numeric; product uuid; loc text; affected int;
begin
 select * into v from public.crm_booking_material_usage where booking_id=p_booking_id for update;
 if not found or v.state<>'draft' then return; end if;
 loc:='tech:'||v.technician_id;
 lock table public.crm_stock_balances in share row exclusive mode;
 for line in select value from jsonb_array_elements(v.items) order by value->>'product_id' loop
  product:=(line->>'product_id')::uuid; qty:=(line->>'quantity')::numeric;
  update public.crm_stock_balances set quantity=quantity-qty where product_id=product and location_id=loc and quantity>=qty;
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'Insufficient technician stock: % / अपुरा स्टॉक',line->>'name'; end if;
  insert into public.crm_stock_movements(request_id,kind,product_id,from_location,quantity,reference,notes,created_by)
   values(gen_random_uuid(),'used',product,loc,qty,'Booking #'||p_booking_id,'Manual bill / booking material deduction',v.recorded_by);
 end loop;
 update public.crm_booking_material_usage set state='deducted',deducted_at=now() where booking_id=p_booking_id;
end $$;
revoke all on function crm_private.crm_apply_booking_material(bigint) from public,anon,authenticated;

create function crm_private.crm_booking_material_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.crm_booking_material_usage where booking_id=old.id)
 and (new.id is distinct from old.id or new.customer_id is distinct from old.customer_id or new.technician_id is distinct from old.technician_id)
 then raise exception 'Clear draft stock entry before changing customer or technician'; end if;
 if new.service_status='completed' and old.service_status is distinct from 'completed' then
  perform crm_private.crm_apply_booking_material(new.id);
 end if;
 return new;
end $$;
revoke all on function crm_private.crm_booking_material_guard() from public,anon,authenticated;
create trigger crm_booking_material_on_close after update on public.bookings for each row execute function crm_private.crm_booking_material_guard();

create function crm_private.crm_booking_material(p_booking_id bigint,p_action text,p_items jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); b public.bookings%rowtype; v public.crm_booking_material_usage%rowtype; loc text; line jsonb; product uuid; qty numeric; nm text; un text; available numeric; items jsonb:='[]'; products jsonb;
begin
 if actor is null or not exists(select 1 from public.crm_user_roles where user_id=actor and role in ('owner','manager','staff')) then raise exception 'Access denied' using errcode='42501'; end if;
 if p_action not in ('read','save','clear') or p_action is null then raise exception 'Invalid action'; end if;
 select * into b from public.bookings where id=p_booking_id for update;
 if not found then raise exception 'Booking not found'; end if;
 select * into v from public.crm_booking_material_usage where booking_id=b.id;
 loc:='tech:'||b.technician_id;
 if p_action='clear' then
  if v.state is distinct from 'draft' then raise exception 'Only a draft can be cleared'; end if;
  delete from public.crm_booking_material_usage where booking_id=b.id;
 elsif p_action='save' then
  if b.service_status not in ('pending','in_progress','completed') or b.technician_id is null then raise exception 'Assign technician and save booking first'; end if;
  if v.state in ('deducted','digital') then raise exception 'Stock already deducted for this booking'; end if;
  if p_items is null or jsonb_typeof(p_items)<>'array' then raise exception 'Select material'; end if;
  if jsonb_array_length(p_items) not between 1 and 50 then raise exception 'Select 1–50 materials'; end if;
  for line in select value from jsonb_array_elements(p_items) loop
   product:=nullif(line->>'product_id','')::uuid; qty:=(line->>'quantity')::numeric;
   if product is null or qty is null or qty::text in ('NaN','Infinity','-Infinity') or qty<=0 or qty>100000 or qty<>round(qty,3) then raise exception 'Invalid material or quantity'; end if;
   if exists(select 1 from jsonb_array_elements(items) e where e->>'product_id'=product::text) then raise exception 'Material listed twice'; end if;
   select p.name,p.unit,coalesce(s.quantity,0) into nm,un,available from public.crm_stock_products p left join public.crm_stock_balances s on s.product_id=p.id and s.location_id=loc where p.id=product;
   if not found or available<qty then raise exception 'Insufficient technician stock: %',coalesce(nm,'Unknown material'); end if;
   items:=items||jsonb_build_array(jsonb_build_object('product_id',product,'name',nm,'unit',un,'quantity',qty));
  end loop;
  insert into public.crm_booking_material_usage(booking_id,customer_id,technician_id,state,items,recorded_by)
  values(b.id,b.customer_id,b.technician_id,'draft',items,actor)
  on conflict(booking_id) do update set items=excluded.items,recorded_by=excluded.recorded_by,recorded_at=now();
  if b.service_status='completed' then perform crm_private.crm_apply_booking_material(b.id); end if;
 end if;
 select * into v from public.crm_booking_material_usage where booking_id=b.id;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'sku',p.sku,'unit',p.unit,'quantity',s.quantity) order by p.name,p.id),'[]')
 into products from public.crm_stock_balances s join public.crm_stock_products p on p.id=s.product_id where s.location_id=loc and s.quantity>0;
 return jsonb_build_object('status',b.service_status,'technician_id',b.technician_id,'technician_name',(select technician_name from public.technicians where id=b.technician_id),'state',v.state,'items',coalesce(v.items,'[]'),'products',products);
end $$;
revoke all on function crm_private.crm_booking_material(bigint,text,jsonb) from public,anon,authenticated;
grant execute on function crm_private.crm_booking_material(bigint,text,jsonb) to authenticated;
create function public.crm_booking_material(p_booking_id bigint,p_action text,p_items jsonb default null)
returns jsonb language sql set search_path='' as $$ select crm_private.crm_booking_material(p_booking_id,p_action,p_items) $$;
revoke all on function public.crm_booking_material(bigint,text,jsonb) from public,anon,authenticated;
grant execute on function public.crm_booking_material(bigint,text,jsonb) to authenticated;

create function crm_private.crm_issue_linked_bill(p_request_id uuid,p_doc_type text,p_customer_id uuid,p_customer jsonb,p_items jsonb,p_notes text,p_source_quotation_id uuid,p_booking_id bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); b public.bookings%rowtype; v public.crm_booking_material_usage%rowtype; doc jsonb; existing_id uuid; chosen_items jsonb; chosen_customer uuid; material_items jsonb; loc text;
begin
 if actor is null or not exists(select 1 from public.crm_user_roles where user_id=actor and role='owner') then raise exception 'Owner access required' using errcode='42501'; end if;
 if p_doc_type='quote' then
  if p_booking_id is not null then raise exception 'Link booking when issuing final bill'; end if;
  return crm_private.crm_save_billing_document(p_request_id,p_doc_type,p_customer_id,p_customer,p_items,p_notes,p_source_quotation_id);
 end if;
 if p_doc_type is distinct from 'bill' then raise exception 'Invalid document type'; end if;
 chosen_items:=p_items; chosen_customer:=p_customer_id;
 if p_source_quotation_id is not null then
  select items,customer_id into chosen_items,chosen_customer from public.crm_billing_documents where id=p_source_quotation_id and doc_type='quote';
  if not found then raise exception 'Quotation not found'; end if;
 end if;
 if p_booking_id is not null then
  select * into b from public.bookings where id=p_booking_id for update;
  if not found or b.service_status not in ('pending','in_progress','completed') or b.technician_id is null or chosen_customer is distinct from b.customer_id then raise exception 'Booking/customer/technician mismatch'; end if;
  select * into v from public.crm_booking_material_usage where booking_id=b.id;
  if v.state='digital' then
   select to_jsonb(d) into doc from public.crm_billing_documents d where d.id=v.billing_document_id and (d.request_id=p_request_id or (p_source_quotation_id is not null and d.source_quotation_id=p_source_quotation_id));
   if found then return doc; end if;
   raise exception 'Digital stock bill already linked to this booking';
  elsif v.state in ('draft','deducted') then raise exception 'Booking material already recorded; clear draft or use existing handwritten bill. No second deduction';
  end if;
  loc:='tech:'||b.technician_id;
  if not exists(select 1 from jsonb_array_elements(chosen_items) e where nullif(e->>'stock_product_id','') is not null) then raise exception 'Linked bill requires stock material'; end if;
  if exists(select 1 from jsonb_array_elements(chosen_items) e where nullif(e->>'stock_product_id','') is not null and e->>'stock_location_id' is distinct from loc) then raise exception 'Select assigned technician stock location for each material'; end if;
 else
  if exists(select 1 from jsonb_array_elements(chosen_items) e where nullif(e->>'stock_product_id','') is not null and e->>'stock_location_id' like 'tech:%') then raise exception 'Technician stock bill requires Booking ID'; end if;
 end if;
 -- Same lock as existing billing RPC, so quote conversion/retry cannot attach an unrelated existing bill.
 lock table public.crm_billing_documents in share row exclusive mode;
 select id into existing_id from public.crm_billing_documents where request_id=p_request_id or (p_source_quotation_id is not null and source_quotation_id=p_source_quotation_id);
 if found then
  if p_booking_id is not null or exists(select 1 from public.crm_booking_material_usage where billing_document_id=existing_id) then raise exception 'Existing bill already issued; open saved copy'; end if;
 end if;
 doc:=crm_private.crm_save_billing_document(p_request_id,p_doc_type,p_customer_id,p_customer,p_items,p_notes,p_source_quotation_id);
 if p_booking_id is not null then
  select jsonb_agg(jsonb_build_object('product_id',e->>'stock_product_id','quantity',e->'quantity','name',e->>'description','unit',e->>'unit')) into material_items from jsonb_array_elements(doc->'items') e where e->>'stock_product_id' is not null;
  insert into public.crm_booking_material_usage(booking_id,customer_id,technician_id,state,items,billing_document_id,recorded_by,deducted_at)
  values(b.id,b.customer_id,b.technician_id,'digital',material_items,(doc->>'id')::uuid,actor,now());
 end if;
 return doc;
end $$;
revoke all on function crm_private.crm_issue_linked_bill(uuid,text,uuid,jsonb,jsonb,text,uuid,bigint) from public,anon,authenticated;
grant execute on function crm_private.crm_issue_linked_bill(uuid,text,uuid,jsonb,jsonb,text,uuid,bigint) to authenticated;
create function public.crm_save_booking_billing_document(p_request_id uuid,p_doc_type text,p_customer_id uuid,p_customer jsonb,p_items jsonb,p_notes text,p_source_quotation_id uuid,p_booking_id bigint)
returns jsonb language sql set search_path='' as $$select crm_private.crm_issue_linked_bill(p_request_id,p_doc_type,p_customer_id,p_customer,p_items,p_notes,p_source_quotation_id,p_booking_id)$$;
revoke all on function public.crm_save_booking_billing_document(uuid,text,uuid,jsonb,jsonb,text,uuid,bigint) from public,anon,authenticated;
grant execute on function public.crm_save_booking_billing_document(uuid,text,uuid,jsonb,jsonb,text,uuid,bigint) to authenticated;
create or replace function public.crm_save_billing_document(p_request_id uuid,p_doc_type text,p_customer_id uuid,p_customer jsonb,p_items jsonb,p_notes text,p_source_quotation_id uuid default null)
returns jsonb language sql set search_path='' as $$select crm_private.crm_issue_linked_bill(p_request_id,p_doc_type,p_customer_id,p_customer,p_items,p_notes,p_source_quotation_id,null)$$;
