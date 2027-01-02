-- Additive, transactional machine assembly. No stock movement is written by migration itself.
begin;
create table public.crm_assembly_templates (
 id uuid primary key default gen_random_uuid(),
 name text not null check (length(trim(name)) between 1 and 180),
 items jsonb not null check (jsonb_typeof(items)='array' and jsonb_array_length(items) between 1 and 100),
 created_by uuid not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index crm_assembly_template_name_idx on public.crm_assembly_templates(lower(trim(name)));
create table public.crm_machine_assemblies (
 id uuid primary key,
 template_id uuid references public.crm_assembly_templates(id) on delete restrict,
 serial text not null unique check(length(serial) between 1 and 60),
 model text not null check(length(trim(model)) between 1 and 180),
 finished_product_id uuid not null unique references public.crm_stock_products(id) on delete restrict,
 location_id text not null references public.crm_stock_locations(id) on delete restrict,
 parts jsonb not null check(jsonb_typeof(parts)='array' and jsonb_array_length(parts) between 1 and 100),
 material_cost numeric(14,2) check(material_cost>=0),
 state text not null default 'assembled' check(state in ('assembled','sold','removed')),
 customer_id uuid references public.customers(id) on delete restrict,
 sale_customer_name text, sale_reference text, billing_document_id uuid references public.crm_billing_documents(id) on delete restrict,
 booking_id bigint references public.bookings(id) on delete restrict,
 sold_at timestamptz, created_at timestamptz not null default now(), created_by uuid not null
);
create index crm_machine_assembly_customer_idx on public.crm_machine_assemblies(customer_id) where customer_id is not null;
alter table public.crm_assembly_templates enable row level security;
alter table public.crm_machine_assemblies enable row level security;
revoke all on public.crm_assembly_templates,public.crm_machine_assemblies from anon,authenticated,public;
grant select on public.crm_assembly_templates,public.crm_machine_assemblies to authenticated;
create policy assembly_template_owner_read on public.crm_assembly_templates for select to authenticated using(exists(select 1 from public.crm_user_roles where user_id=(select auth.uid()) and role='owner'));
create policy assembly_owner_read on public.crm_machine_assemblies for select to authenticated using(exists(select 1 from public.crm_user_roles where user_id=(select auth.uid()) and role='owner'));
alter table public.crm_stock_movements drop constraint crm_stock_movements_kind_check;
alter table public.crm_stock_movements add constraint crm_stock_movements_kind_check check(kind in('opening','purchase','transfer','used','adjust_in','adjust_out','assembly_in','assembly_out'));

create function crm_private.crm_machine_assembly_action(p_request_id uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); tid uuid; model_name text; serial_name text; loc text; lines jsonb;
 part jsonb; pid uuid; q numeric; prod public.crm_stock_products%rowtype; part_rows jsonb:='[]'::jsonb;
 cost numeric:=0; complete_cost boolean:=true; retail numeric; wholesale numeric; output_id uuid; result jsonb;
 begin
 if actor is null or not exists(select 1 from public.crm_user_roles where user_id=actor and role='owner') then raise exception 'Owner access required' using errcode='42501'; end if;
 if p_request_id is null or p_data is null or p_action is null or p_action not in ('template','assemble') then raise exception 'Invalid assembly request'; end if;
 lock table public.crm_stock_balances in share row exclusive mode;
 if p_action='assemble' then
  select to_jsonb(a) into result from public.crm_machine_assemblies a where id=p_request_id;
  if found then return result; end if;
 else
  select to_jsonb(t) into result from public.crm_assembly_templates t where id=p_request_id;
  if found then return result; end if;
 end if;
 tid:=nullif(p_data->>'template_id','')::uuid;
 if tid is not null and not exists(select 1 from public.crm_assembly_templates where id=tid) then raise exception 'Template not found'; end if;
 model_name:=trim(coalesce(p_data->>'model',''));
 if length(model_name) not between 1 and 180 then raise exception 'Enter model name'; end if;
 lines:=p_data->'items';
 if lines is null or jsonb_typeof(lines)<>'array' or jsonb_array_length(lines) not between 1 and 100 then raise exception 'Add 1–100 parts'; end if;
 if exists(select 1 from jsonb_array_elements(lines) e group by e->>'product_id' having count(*)>1) then raise exception 'Repeated part: combine quantities'; end if;
 loc:=p_data->>'location_id';
 if p_action='assemble' and (loc not in ('shop','godown') or loc is null or not exists(select 1 from public.crm_stock_locations where id=loc)) then raise exception 'Select assembly location'; end if;
 for part in select value from jsonb_array_elements(lines) order by value->>'product_id' loop
  pid:=nullif(part->>'product_id','')::uuid; q:=nullif(part->>'quantity','')::numeric;
  if pid is null or q is null or q<=0 or q>1000000 or q<>round(q,3) then raise exception 'Invalid part or quantity'; end if;
  select * into prod from public.crm_stock_products where id=pid;
  if not found or exists(select 1 from public.crm_machine_assemblies where finished_product_id=pid) or prod.category in ('RO Machine','Assembled RO') then raise exception 'Select raw material, not finished machine'; end if;
  if lower(trim(prod.unit)) in ('nos','no','pcs','piece','pieces','pc') and q<>trunc(q) then raise exception 'Whole-number quantity required for %',prod.name; end if;
  if p_action='assemble' then
   update public.crm_stock_balances set quantity=quantity-q where product_id=pid and location_id=loc and quantity>=q;
   if not found then raise exception 'Insufficient stock: % / अपुरा स्टॉक',prod.name; end if;
   if prod.purchase_price is null then complete_cost:=false; else cost:=cost+round(q*prod.purchase_price,2); end if;
   part_rows:=part_rows||jsonb_build_array(jsonb_build_object('product_id',pid,'name',prod.name,'sku',prod.sku,'unit',prod.unit,'quantity',q,'unit_cost',prod.purchase_price));
  else
   part_rows:=part_rows||jsonb_build_array(jsonb_build_object('product_id',pid,'quantity',q));
  end if;
 end loop;
 if p_action='template' then
  if tid is null then
   insert into public.crm_assembly_templates as t(id,name,items,created_by) values(p_request_id,model_name,part_rows,actor) returning to_jsonb(t) into result;
  else
   update public.crm_assembly_templates t set name=model_name,items=part_rows,updated_at=now() where id=tid returning to_jsonb(t) into result;
  end if;
  return result;
 end if;
 serial_name:=upper(trim(coalesce(nullif(p_data->>'serial',''),'MWP-'||left(replace(p_request_id::text,'-',''),16))));
 if serial_name !~ '^[A-Z0-9][A-Z0-9_-]{0,59}$' then raise exception 'Serial must use letters, numbers, dash or underscore'; end if;
 if exists(select 1 from public.crm_machine_assemblies where serial=serial_name) or exists(select 1 from public.crm_stock_products where lower(sku)=lower('ASM-'||serial_name)) then raise exception 'Machine serial already exists'; end if;
 retail:=nullif(p_data->>'retail_price','')::numeric; wholesale:=nullif(p_data->>'wholesale_price','')::numeric;
 if cost>10000000 or (retail is not null and (retail<0 or retail>10000000 or retail<>round(retail,2))) or (wholesale is not null and (wholesale<0 or wholesale>10000000 or wholesale<>round(wholesale,2))) then raise exception 'Invalid price'; end if;
 insert into public.crm_stock_products(request_id,sku,name,category,unit,min_qty,purchase_price,retail_price,wholesale_price)
 values(gen_random_uuid(),'ASM-'||serial_name,model_name||' · '||serial_name,'Assembled RO','Nos',0,case when complete_cost then cost else null end,retail,wholesale) returning id into output_id;
 insert into public.crm_machine_assemblies as a(id,template_id,serial,model,finished_product_id,location_id,parts,material_cost,created_by)
 values(p_request_id,tid,serial_name,model_name,output_id,loc,part_rows,case when complete_cost then cost else null end,actor) returning to_jsonb(a) into result;
 for part in select value from jsonb_array_elements(part_rows) loop
  insert into public.crm_stock_movements(request_id,kind,product_id,from_location,quantity,unit_cost,reference,notes,created_by)
  values(gen_random_uuid(),'assembly_out',(part->>'product_id')::uuid,loc,(part->>'quantity')::numeric,(part->>'unit_cost')::numeric,'Assembly '||serial_name,'Raw material used to assemble one machine',actor);
 end loop;
 insert into public.crm_stock_balances(product_id,location_id,quantity) values(output_id,loc,1);
 insert into public.crm_stock_movements(request_id,kind,product_id,to_location,quantity,unit_cost,reference,notes,created_by)
 values(gen_random_uuid(),'assembly_in',output_id,loc,1,case when complete_cost then cost else null end,'Assembly '||serial_name,'Finished machine produced (not a supplier purchase)',actor);
 return result;
end $$;

-- Track the exact serialized unit automatically when an existing bill or handwritten call-close deducts it.
create function crm_private.crm_assembly_track_movement()
returns trigger language plpgsql security definer set search_path='' as $$
declare a public.crm_machine_assemblies%rowtype; c uuid; nm text; bid bigint; bill uuid; sale_ref text;
begin
 select * into a from public.crm_machine_assemblies where finished_product_id=new.product_id for update;
 if not found then return new; end if;
 if new.quantity<>1 then raise exception 'Assembled machine must move as one whole serialized unit'; end if;
 if new.kind='assembly_in' then
  if a.state<>'assembled' or new.from_location is not null or new.to_location is distinct from a.location_id or new.reference is distinct from 'Assembly '||a.serial or exists(select 1 from public.crm_stock_movements where product_id=a.finished_product_id and kind='assembly_in' and id<>new.id) then raise exception 'Serialized machine already produced'; end if;
  return new;
 end if;
 if a.state<>'assembled' then raise exception 'Serialized machine is already sold or removed'; end if;
 if new.kind='transfer' then return new; end if;
 if new.kind not in ('used','adjust_out') then raise exception 'Use Machine Assembly to produce serialized stock'; end if;
 if new.kind='used' then
  if new.billing_document_id is not null then
   bill:=new.billing_document_id;
   select customer_id,customer_name,doc_number into c,nm,sale_ref from public.crm_billing_documents where id=bill and doc_type='bill';
   if not found then raise exception 'Assembly billing document not found'; end if;
  elsif new.reference ~ '^Booking #[0-9]+$' and new.notes='Manual bill / booking material deduction' then
   bid:=substring(new.reference from 10)::bigint;
   select b.customer_id,cu.name into c,nm from public.bookings b join public.customers cu on cu.id=b.customer_id
   where b.id=bid and new.from_location='tech:'||b.technician_id
   and exists(select 1 from public.crm_booking_material_usage v where v.booking_id=b.id and v.state='draft' and exists(select 1 from jsonb_array_elements(v.items) e where e->>'product_id'=a.finished_product_id::text));
   sale_ref:=new.reference;
   if not found then raise exception 'Assembly booking not found'; end if;
  end if;
  update public.crm_machine_assemblies set state='sold',customer_id=c,sale_customer_name=nm,sale_reference=sale_ref,billing_document_id=bill,booking_id=bid,sold_at=now() where id=a.id;
 else
  update public.crm_machine_assemblies set state='removed',sold_at=now() where id=a.id;
 end if;
 return new;
end $$;
create trigger crm_assembly_track_movement_trigger after insert on public.crm_stock_movements for each row execute function crm_private.crm_assembly_track_movement();
create function public.crm_machine_assembly_action(p_request_id uuid,p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path='' as $$select crm_private.crm_machine_assembly_action(p_request_id,p_action,p_data)$$;
revoke all on function crm_private.crm_machine_assembly_action(uuid,text,jsonb),public.crm_machine_assembly_action(uuid,text,jsonb),crm_private.crm_assembly_track_movement() from public,anon,authenticated;
grant execute on function crm_private.crm_machine_assembly_action(uuid,text,jsonb),public.crm_machine_assembly_action(uuid,text,jsonb) to authenticated;
commit;
