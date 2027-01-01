-- REVIEW FIRST. Isolated test migration only; never run on live before approval.
-- Private photo evidence and reviewed historical card. No payment, stock or AMC ledger writes.
begin;
create table public.crm_service_card_imports (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 created_by uuid not null default auth.uid() references auth.users(id),
 source_sha256 text not null unique check(source_sha256 ~ '^[0-9a-f]{64}$'),
 photo_mime text not null check(photo_mime in ('image/jpeg','image/png')),
 photo_size integer not null check(photo_size between 1 and 5242880),
 photo_path text generated always as (id::text||'/original.'||case photo_mime when 'image/png' then 'png' else 'jpg' end) stored,
 card_data jsonb not null check(jsonb_typeof(card_data)='object' and octet_length(card_data::text)<=40000),
 status text not null default 'reviewed' check(status in ('reviewed','imported')),
 customer_id uuid references public.customers(id),
 imported_at timestamptz,
 imported_by uuid references auth.users(id),
 check((status='reviewed' and customer_id is null and imported_at is null and imported_by is null) or (status='imported' and customer_id is not null and imported_at is not null and imported_by is not null))
);
alter table public.crm_service_card_imports enable row level security;
revoke all on public.crm_service_card_imports from public,anon,authenticated;
grant select on public.crm_service_card_imports to authenticated;
grant insert(id,source_sha256,photo_mime,photo_size,card_data) on public.crm_service_card_imports to authenticated;
grant update(status,customer_id,imported_at,imported_by) on public.crm_service_card_imports to authenticated;
create policy service_card_review_read on public.crm_service_card_imports for select to authenticated using(exists(select 1 from public.crm_user_roles r where r.user_id=(select auth.uid()) and r.role in ('owner','manager','staff')));
create policy service_card_review_create on public.crm_service_card_imports for insert to authenticated with check(created_by=(select auth.uid()) and status='reviewed' and exists(select 1 from public.crm_user_roles r where r.user_id=(select auth.uid()) and r.role in ('owner','manager','staff')));
create policy service_card_review_owner_update on public.crm_service_card_imports for update to authenticated using(status='reviewed' and exists(select 1 from public.crm_user_roles r where r.user_id=(select auth.uid()) and r.role='owner')) with check(status='imported' and imported_by=(select auth.uid()) and exists(select 1 from public.crm_user_roles r where r.user_id=(select auth.uid()) and r.role='owner'));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('crm-service-card-photos','crm-service-card-photos',false,5242880,array['image/jpeg','image/png']);
create policy service_card_private_read on storage.objects for select to authenticated using(bucket_id='crm-service-card-photos' and exists(select 1 from public.crm_service_card_imports a where a.photo_path=objects.name) and exists(select 1 from public.crm_user_roles r where r.user_id=(select auth.uid()) and r.role in ('owner','manager','staff')));
create policy service_card_private_upload on storage.objects for insert to authenticated with check(bucket_id='crm-service-card-photos' and exists(select 1 from public.crm_service_card_imports a where a.photo_path=objects.name and a.status='reviewed' and a.created_by=(select auth.uid())) and exists(select 1 from public.crm_user_roles r where r.user_id=(select auth.uid()) and r.role in ('owner','manager','staff')));
-- No update/delete storage policy: must not overwrite/delete original evidence.
-- Owner uses existing invoker permissions for history insertion. Staff and manager capture
-- and review, but cannot bypass existing financial/history privileges. No AMC or payment
-- creation from a written amount. Historical coverage remains readable in card_data.
create or replace function public.crm_confirm_service_card(p_card_id uuid,p_existing_customer_id uuid default null,p_allow_shared boolean default false)
returns uuid language plpgsql security invoker set search_path='' as $$
declare a public.crm_service_card_imports%rowtype; c jsonb; v jsonb; cv jsonb; uidv uuid; result uuid; nm text; ph text; alt text; ct text; inst date; ws date; we date; v_kind text; v_date date; v_charge text; v_work text; v_parts text; v_notes text; months integer;
begin
 uidv:=auth.uid();
 if uidv is null or not exists(select 1 from public.crm_user_roles r where r.user_id=uidv and r.role='owner') then raise exception 'Owner approval required' using errcode='42501'; end if;
 select * into a from public.crm_service_card_imports where id=p_card_id;
 if not found then raise exception 'Card not found'; end if;
 if a.status='imported' then return a.customer_id; end if;
 select * into a from public.crm_service_card_imports where id=p_card_id for update;
 if not found then select * into a from public.crm_service_card_imports where id=p_card_id; if a.status='imported' then return a.customer_id; end if; raise exception 'Card unavailable'; end if;
 if a.status='imported' then return a.customer_id; end if;
 if not exists(select 1 from storage.objects o where o.bucket_id='crm-service-card-photos' and o.name=a.photo_path) then raise exception 'Original card photo missing; retry photo upload first'; end if;
 c:=a.card_data;
 if jsonb_typeof(c->'visits') is distinct from 'array' or jsonb_typeof(c->'coverage') is distinct from 'array' then raise exception 'Review data invalid'; end if;
 if jsonb_array_length(c->'visits')>30 or jsonb_array_length(c->'coverage')>12 then raise exception 'Too many card rows'; end if;
 nm:=btrim(coalesce(c->>'name',''));ph:=coalesce(c->>'phone','');alt:=coalesce(c->>'alternate','');ct:=nullif(c->>'customerType','');
 if nm='' or length(nm)>180 or ph !~ '^[6-9][0-9]{9}$' or (alt<>'' and (alt !~ '^[6-9][0-9]{9}$' or alt=ph)) then raise exception 'Verify customer name and mobile'; end if;
 if length(coalesce(c->>'address',''))>500 or length(coalesce(c->>'area',''))>100 or length(coalesce(c->>'model',''))>120 or length(coalesce(c->>'note',''))>1000 then raise exception 'Customer fields too long'; end if;
 if ct is not null and ct not in ('New Machine','AMC','One-time Work') then raise exception 'Invalid customer type'; end if;
 if nullif(c->>'installation','') is not null then
  if (c->>'installation') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid installation date'; end if; inst:=(c->>'installation')::date;
 end if;
 if inst is not null and (inst<'1900-01-01' or inst>'2100-12-31') then raise exception 'Invalid installation date'; end if;
 if ct='New Machine' and inst is null then raise exception 'Installation date required'; end if;
 -- Validate exact historical coverage dates and preserve them in card_data.
 for cv in select value from jsonb_array_elements(c->'coverage') loop
  if coalesce(cv->>'type','') not in ('Warranty','AMC') or coalesce(cv->>'start','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or coalesce(cv->>'end','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (cv->>'start')::date>(cv->>'end')::date or coalesce(cv->>'charged','') !~ '^([0-9]{1,7}(\.[0-9]{1,2})?)?$' then raise exception 'Verify coverage dates and amounts'; end if;
  if (cv->>'start')::date<'1900-01-01' or (cv->>'end')::date>'2100-12-31' then raise exception 'Invalid coverage date'; end if;
  if cv->>'type'='Warranty' then if ws is not null then raise exception 'Multiple warranty records; preserve in card review first';end if;ws:=(cv->>'start')::date;we:=(cv->>'end')::date;end if;
 end loop;
 if ct='New Machine' and ws is not null then select warranty_months into strict months from public.crm_service_rules where id=1; if ws<>inst or we<>(inst+pg_catalog.make_interval(months=>months))::date then raise exception 'Card warranty differs from current New Machine rules; preserve the historical card dates for review';end if;end if;
 perform pg_catalog.pg_advisory_xact_lock(913726401);
 if p_existing_customer_id is not null then
  select id into result from public.customers where id=p_existing_customer_id and right(regexp_replace(phone,'[^0-9]','','g'),10)=ph;
  if result is null then raise exception 'Existing customer must match the reviewed primary mobile';end if;
 else
  if not coalesce(p_allow_shared,false) and exists(select 1 from public.customers where right(regexp_replace(phone,'[^0-9]','','g'),10)=ph or (alt<>'' and right(regexp_replace(phone,'[^0-9]','','g'),10)=alt)) then raise exception 'Existing/shared number found. Choose an existing customer or confirm a separate customer';end if;
  v_notes:=concat_ws(E'\n',nullif(c->>'note',''),case when alt<>'' then 'Alternate mobile on historical card (not verified for messages): '||alt end,'Historical service card: '||a.id::text);
  insert into public.customers(name,phone,address,area,model,customer_type,customer_status,installation_date,warranty_start_date,warranty_expiry_date,notes)
  values(nm,ph,nullif(c->>'address',''),nullif(c->>'area',''),nullif(c->>'model',''),ct,'Active',inst,ws,we,v_notes) returning id into result;
 end if;
 for v in select value from jsonb_array_elements(c->'visits') loop
  v_kind:=coalesce(v->>'kind','');v_work:=btrim(coalesce(v->>'work',''));v_parts:=coalesce(v->>'parts','');v_charge:=coalesce(v->>'charged','');
  if v_kind not in ('Installation','Free Service','One-time Service','AMC Contract','Other') or coalesce(v->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or v_work='' or length(v_work)>500 or length(v_parts)>200 or v_charge !~ '^([0-9]{1,7}(\.[0-9]{1,2})?)?$' then raise exception 'Verify service history rows'; end if;
  v_date:=(v->>'date')::date; if v_date<'1900-01-01' or v_date>'2100-12-31' then raise exception 'Invalid visit date';end if;
  if exists(select 1 from public.service_history h where h.customer_id=result and h.service_date=v_date and coalesce(h.work_done,'')=v_work and coalesce(h.parts_replaced,'')=v_parts) then raise exception 'Matching historical service already exists; review duplicate before importing';end if;
  v_notes:='Imported from historical service card '||a.id::text||case when v_charge<>'' then '; amount written: INR '||v_charge||' (payment unverified)' else '' end;
  insert into public.service_history(customer_id,service_date,service_type,work_done,parts_replaced,service_charge,paid_amount,pending_amount,next_service_date,notes) values(result,v_date,v_kind,v_work,nullif(v_parts,''),null,null,null,null,v_notes);
 end loop;
 update public.crm_service_card_imports set status='imported',customer_id=result,imported_at=now(),imported_by=uidv where id=a.id;
 return result;
end; $$;
revoke all on function public.crm_confirm_service_card(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.crm_confirm_service_card(uuid,uuid,boolean) to authenticated;
commit;
