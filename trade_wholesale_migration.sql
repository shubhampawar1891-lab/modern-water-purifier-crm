
create table public.crm_wholesale_buyers(
 id uuid primary key, name text not null, phone text not null, shop_name text not null default '', address text not null default '', created_at timestamptz not null default now());
create unique index crm_wholesale_buyers_phone_unique on public.crm_wholesale_buyers(phone);
create table public.crm_trade_documents(
 id uuid primary key, number bigint generated always as identity unique, kind text not null check(kind in ('sale','purchase')), buyer_id uuid references public.crm_wholesale_buyers(id), supplier_id uuid references public.crm_stock_suppliers(id), party_name text not null, location text not null check(location in ('shop','godown')), document_date date not null, due_date date, reference text not null default '', lines jsonb not null, total numeric(14,2) not null check(total>=0), created_by uuid not null, created_at timestamptz not null default now(), check((kind='sale' and buyer_id is not null and supplier_id is null) or (kind='purchase' and supplier_id is not null and buyer_id is null)));
create unique index crm_trade_purchase_ref_unique on public.crm_trade_documents(supplier_id, lower(reference)) where kind='purchase' and reference<>'';
create table public.crm_trade_payments(
 id uuid primary key, document_id uuid not null references public.crm_trade_documents(id), amount numeric(14,2) not null check(amount>0), payment_date date not null, payment_method text not null, reference_number text not null default '', created_by uuid not null, created_at timestamptz not null default now());
alter table public.crm_wholesale_buyers enable row level security;
alter table public.crm_trade_documents enable row level security;
alter table public.crm_trade_payments enable row level security;
revoke all on public.crm_wholesale_buyers,public.crm_trade_documents,public.crm_trade_payments from public,anon,authenticated;
grant select on public.crm_wholesale_buyers,public.crm_trade_documents,public.crm_trade_payments to authenticated;
create policy trade_buyers_read on public.crm_wholesale_buyers for select to authenticated using(exists(select 1 from public.crm_user_roles where user_id=auth.uid() and role in ('owner','staff')));
create policy trade_documents_read on public.crm_trade_documents for select to authenticated using(exists(select 1 from public.crm_user_roles where user_id=auth.uid() and (role='owner' or (role='staff' and kind='sale'))));
create policy trade_payments_read on public.crm_trade_payments for select to authenticated using(exists(select 1 from public.crm_trade_documents d where d.id=document_id));
create function crm_private.crm_trade_catalog() returns jsonb language plpgsql security definer set search_path='' as $$
declare r text; begin
select role into r from public.crm_user_roles where user_id=auth.uid();
if r is null or r not in ('owner','staff') then raise exception 'Access denied' using errcode='42501'; end if;
return jsonb_build_object('products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'sku',p.sku,'unit',p.unit,'shop',coalesce(s.quantity,0),'godown',coalesce(g.quantity,0)) order by p.name) from public.crm_stock_products p left join public.crm_stock_balances s on s.product_id=p.id and s.location_id='shop' left join public.crm_stock_balances g on g.product_id=p.id and g.location_id='godown'),'[]'::jsonb),'suppliers',case when r='owner' then coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) from public.crm_stock_suppliers),'[]'::jsonb) else '[]'::jsonb end);
end $$;
create function public.crm_trade_catalog() returns jsonb language sql set search_path='' as $$select crm_private.crm_trade_catalog()$$;
create function crm_private.crm_trade_action(p_id uuid,p_action text,p_data jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r text; k text; party uuid; partyname text; loc text; docdate date; due date; ref text; ln jsonb; snapshot jsonb:='[]'; prod public.crm_stock_products%rowtype; qty numeric; rate numeric; amount numeric; sumtotal numeric:=0; paid numeric; method text; doc public.crm_trade_documents%rowtype; affected int;
begin
select role into r from public.crm_user_roles where user_id=u;
if r is null or r not in ('owner','staff') then raise exception 'Access denied' using errcode='42501'; end if;
if p_id is null or p_data is null then raise exception 'Missing request'; end if;
lock table public.crm_stock_balances in share row exclusive mode;
if p_action='buyer' then
 if exists(select 1 from public.crm_wholesale_buyers where id=p_id) then return p_id; end if;
 partyname:=trim(coalesce(p_data->>'name','')); ref:=regexp_replace(coalesce(p_data->>'phone',''),'[^0-9]','','g');
 if partyname='' or length(partyname)>250 or ref !~ '^[0-9]{10,15}$' or length(coalesce(p_data->>'shop_name',''))>250 or length(coalesce(p_data->>'address',''))>1500 then raise exception 'Valid name and phone required'; end if;
 insert into public.crm_wholesale_buyers(id,name,phone,shop_name,address) values(p_id,partyname,ref,coalesce(p_data->>'shop_name',''),coalesce(p_data->>'address',''));
elsif p_action='document' then
 k:=p_data->>'kind'; if k is null or k not in ('sale','purchase') or (k='purchase' and r<>'owner') then raise exception 'Access denied' using errcode='42501'; end if;
 select * into doc from public.crm_trade_documents where id=p_id;
 if found then if doc.kind<>k then raise exception 'Request conflict'; end if; return p_id; end if;
 party:=(p_data->>'party_id')::uuid; loc:=p_data->>'location'; docdate:=(p_data->>'date')::date; due:=nullif(p_data->>'due_date','')::date; ref:=trim(coalesce(p_data->>'reference',''));
 if k='sale' then select name into partyname from public.crm_wholesale_buyers where id=party; else select name into partyname from public.crm_stock_suppliers where id=party; end if;
 if partyname is null or loc is null or loc not in ('shop','godown') or docdate is null or (due is not null and due<docdate) or length(ref)>250 or (k='purchase' and ref='') or jsonb_typeof(p_data->'lines') is distinct from 'array' or jsonb_array_length(p_data->'lines') not between 1 and 50 then raise exception 'Invalid document details'; end if;
 for ln in select value from jsonb_array_elements(p_data->'lines') loop
  select * into prod from public.crm_stock_products where id=(ln->>'product_id')::uuid;
  qty:=(ln->>'quantity')::numeric; rate:=(ln->>'rate')::numeric;
  if prod.id is null or qty is null or qty<=0 or qty>1000000 or qty<>round(qty,3) or rate is null or rate<0 or rate>10000000 or rate<>round(rate,2) then raise exception 'Invalid material, quantity or rate'; end if;
  amount:=round(qty*rate,2); sumtotal:=sumtotal+amount;
  if k='sale' then
   update public.crm_stock_balances set quantity=quantity-qty where product_id=prod.id and location_id=loc and quantity>=qty;
   get diagnostics affected=row_count; if affected<>1 then raise exception 'Insufficient stock: %',prod.name; end if;
  else
   insert into public.crm_stock_balances as b(product_id,location_id,quantity) values(prod.id,loc,qty) on conflict(product_id,location_id) do update set quantity=b.quantity+excluded.quantity;
  end if;
  insert into public.crm_stock_movements(request_id,kind,product_id,from_location,to_location,quantity,supplier_id,unit_cost,reference,notes,created_by) values(gen_random_uuid(),case when k='sale' then 'used' else 'purchase' end,prod.id,case when k='sale' then loc end,case when k='purchase' then loc end,qty,case when k='purchase' then party end,case when k='purchase' then rate end,p_id::text,'Wholesale / purchase document',u);
  snapshot:=snapshot||jsonb_build_array(jsonb_build_object('product_id',prod.id,'name',prod.name,'sku',prod.sku,'unit',prod.unit,'quantity',qty,'rate',rate,'amount',amount));
 end loop;
 insert into public.crm_trade_documents(id,kind,buyer_id,supplier_id,party_name,location,document_date,due_date,reference,lines,total,created_by) values(p_id,k,case when k='sale' then party end,case when k='purchase' then party end,partyname,loc,docdate,due,ref,snapshot,sumtotal,u);
elsif p_action='payment' then
 select * into doc from public.crm_trade_documents where id=(p_data->>'document_id')::uuid for update;
 if not found or (doc.kind='purchase' and r<>'owner') then raise exception 'Access denied' using errcode='42501'; end if;
 if exists(select 1 from public.crm_trade_payments where id=p_id and document_id=doc.id) then return p_id; end if;
 amount:=(p_data->>'amount')::numeric; docdate:=(p_data->>'date')::date; method:=p_data->>'method'; ref:=trim(coalesce(p_data->>'reference',''));
 select coalesce(sum(tp.amount),0) into paid from public.crm_trade_payments tp where document_id=doc.id;
 if amount is null or amount<=0 or amount<>round(amount,2) or amount>doc.total-paid or docdate is null or method is null or method not in ('Cash','UPI','Bank Transfer','Card','Other') or length(ref)>250 then raise exception 'Invalid payment or exceeds pending amount'; end if;
 insert into public.crm_trade_payments(id,document_id,amount,payment_date,payment_method,reference_number,created_by) values(p_id,doc.id,amount,docdate,method,ref,u);
else raise exception 'Invalid action'; end if;
return p_id;
end $$;
create function public.crm_trade_action(p_id uuid,p_action text,p_data jsonb) returns uuid language sql set search_path='' as $$select crm_private.crm_trade_action(p_id,p_action,p_data)$$;
revoke all on function public.crm_trade_catalog(),public.crm_trade_action(uuid,text,jsonb),crm_private.crm_trade_catalog(),crm_private.crm_trade_action(uuid,text,jsonb) from public,anon;
grant execute on function public.crm_trade_catalog(),public.crm_trade_action(uuid,text,jsonb),crm_private.crm_trade_catalog(),crm_private.crm_trade_action(uuid,text,jsonb) to authenticated;
