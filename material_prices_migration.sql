alter table public.crm_stock_products
 add column purchase_price numeric check (purchase_price between 0 and 10000000 and purchase_price=round(purchase_price,2)),
 add column retail_price numeric check (retail_price between 0 and 10000000 and retail_price=round(retail_price,2)),
 add column wholesale_price numeric check (wholesale_price between 0 and 10000000 and wholesale_price=round(wholesale_price,2));
CREATE OR REPLACE FUNCTION crm_private.crm_stock_action(p_request_id uuid, p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare purchase_default numeric; retail_default numeric; wholesale_default numeric; u uuid:=auth.uid(); outrow jsonb; product uuid; supplier uuid; source text; dest text; loc text; tech bigint; techname text; kind text; qty numeric; cost numeric; minimum numeric; sku text; name text; unit text; cat text; ref text; notes text; phone text; address text; affected int;
begin
 if u is null or not exists(select 1 from public.crm_user_roles where user_id=u and role='owner') then raise exception 'Owner access required' using errcode='42501'; end if;
 if p_request_id is null or p_data is null then raise exception 'Missing request'; end if;
 -- Serialize inventory transactions (including retries) to prevent overselling and duplicate deductions.
 lock table public.crm_stock_balances in share row exclusive mode;
 if p_action in ('product','prices') then
  purchase_default:=nullif(p_data->>'purchase_price','')::numeric;
  retail_default:=nullif(p_data->>'retail_price','')::numeric;
  wholesale_default:=nullif(p_data->>'wholesale_price','')::numeric;
 end if;
 if p_action='prices' then
  update public.crm_stock_products as t set purchase_price=purchase_default,retail_price=retail_default,wholesale_price=wholesale_default where id=(p_data->>'product_id')::uuid returning to_jsonb(t) into outrow;
  if not found then raise exception 'Material not found'; end if;
 elsif p_action='product' then
  select to_jsonb(t) into outrow from public.crm_stock_products t where request_id=p_request_id;
  if found then return outrow; end if;
  sku:=trim(coalesce(p_data->>'sku','')); name:=trim(coalesce(p_data->>'name','')); unit:=trim(coalesce(p_data->>'unit','Nos')); cat:=trim(coalesce(p_data->>'category','Other')); minimum:=coalesce((p_data->>'min_qty')::numeric,0);
  if sku='' or name='' or unit='' or cat='' or length(sku)>80 or length(name)>250 or length(unit)>40 or length(cat)>80 or minimum<0 or minimum>1000000 or minimum<>round(minimum,3) then raise exception 'Invalid material details'; end if;
  insert into public.crm_stock_products as t(request_id,sku,name,unit,category,min_qty,purchase_price,retail_price,wholesale_price) values(p_request_id,sku,name,unit,cat,minimum,purchase_default,retail_default,wholesale_default) returning to_jsonb(t) into outrow;
 elsif p_action='supplier' then
  select to_jsonb(t) into outrow from public.crm_stock_suppliers t where request_id=p_request_id;
  if found then return outrow; end if;
  name:=trim(coalesce(p_data->>'name','')); phone:=trim(coalesce(p_data->>'phone','')); address:=trim(coalesce(p_data->>'address',''));
  if name='' or length(name)>250 or length(phone)>60 or length(address)>1500 then raise exception 'Invalid supplier details'; end if;
  insert into public.crm_stock_suppliers as t(request_id,name,phone,address) values(p_request_id,name,phone,address) returning to_jsonb(t) into outrow;
 elsif p_action='movement' then
  select to_jsonb(t) into outrow from public.crm_stock_movements t where request_id=p_request_id;
  if found then return outrow; end if;
  kind:=p_data->>'kind'; product:=(p_data->>'product_id')::uuid; qty:=(p_data->>'quantity')::numeric;
  source:=nullif(p_data->>'from_location',''); dest:=nullif(p_data->>'to_location',''); supplier:=nullif(p_data->>'supplier_id','')::uuid; cost:=nullif(p_data->>'unit_cost','')::numeric;
  ref:=trim(coalesce(p_data->>'reference','')); notes:=trim(coalesce(p_data->>'notes',''));
  if qty is null or qty<=0 or qty>1000000 or qty<>round(qty,3) or length(ref)>250 or length(notes)>1500 then raise exception 'Invalid quantity or notes'; end if;
  if product is null or not exists(select 1 from public.crm_stock_products where id=product) then raise exception 'Select material'; end if;
  if kind in ('opening','purchase','adjust_in') then
   if source is not null or dest is null then raise exception 'Select destination only'; end if;
  elsif kind in ('used','adjust_out') then
   if source is null or dest is not null then raise exception 'Select source only'; end if;
  elsif kind='transfer' then
   if source is null or dest is null or source=dest then raise exception 'Choose two different locations'; end if;
  else raise exception 'Invalid movement type'; end if;
  if kind='purchase' then
   if supplier is null or cost is null or cost<0 or cost>10000000 or cost<>round(cost,2) then raise exception 'Supplier and purchase price required'; end if;
  elsif supplier is not null or cost is not null then raise exception 'Purchase values only allowed for purchase'; end if;
  if kind in ('adjust_in','adjust_out') and notes='' then raise exception 'Correction reason required'; end if;
  foreach loc in array array[source,dest] loop
   if loc is not null and not exists(select 1 from public.crm_stock_locations where id=loc) then
    if loc !~ '^tech:[0-9]+$' then raise exception 'Unknown location'; end if;
    tech:=substring(loc from 6)::bigint;
    select technician_name into techname from public.technicians where id=tech;
    if not found then raise exception 'Unknown technician'; end if;
    insert into public.crm_stock_locations(id,name,technician_id) values(loc,techname,tech);
   end if;
  end loop;
  if source is not null then
   update public.crm_stock_balances set quantity=quantity-qty where product_id=product and location_id=source and quantity>=qty;
   get diagnostics affected=row_count;
   if affected<>1 then raise exception 'Not enough stock at source / अपुरा स्टॉक'; end if;
  end if;
  if dest is not null then
   insert into public.crm_stock_balances as b(product_id,location_id,quantity) values(product,dest,qty)
   on conflict(product_id,location_id) do update set quantity=b.quantity+excluded.quantity;
  end if;
  insert into public.crm_stock_movements as t(request_id,kind,product_id,from_location,to_location,quantity,supplier_id,unit_cost,reference,notes,created_by)
  values(p_request_id,kind,product,source,dest,qty,supplier,cost,ref,notes,u) returning to_jsonb(t) into outrow;
 else raise exception 'Invalid inventory action'; end if;
 return outrow;
end $function$
;
CREATE OR REPLACE FUNCTION crm_private.crm_trade_catalog()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r text; begin
select role into r from public.crm_user_roles where user_id=auth.uid();
if r is null or r not in ('owner','staff') then raise exception 'Access denied' using errcode='42501'; end if;
return jsonb_build_object('products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'sku',p.sku,'unit',p.unit,'shop',coalesce(s.quantity,0),'godown',coalesce(g.quantity,0),'retail_price',p.retail_price,'wholesale_price',p.wholesale_price)||case when r='owner' then jsonb_build_object('purchase_price',p.purchase_price) else '{}'::jsonb end order by p.name) from public.crm_stock_products p left join public.crm_stock_balances s on s.product_id=p.id and s.location_id='shop' left join public.crm_stock_balances g on g.product_id=p.id and g.location_id='godown'),'[]'::jsonb),'suppliers',case when r='owner' then coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) from public.crm_stock_suppliers),'[]'::jsonb) else '[]'::jsonb end);
end $function$
;