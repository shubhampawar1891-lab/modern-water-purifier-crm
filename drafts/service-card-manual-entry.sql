-- Additive manual entry migration. Existing photo rows keep required image metadata.
begin;
alter table public.crm_service_card_imports
 add column source_kind text not null default 'photo' check(source_kind in ('photo','manual')),
 alter column photo_mime drop not null,
 alter column photo_size drop not null;
alter table public.crm_service_card_imports add constraint crm_card_source_valid check(
 (source_kind='photo' and photo_mime is not null and photo_size is not null)
 or (source_kind='manual' and photo_mime is null and photo_size is null));
alter table public.crm_service_card_imports alter column photo_path set expression as (
 case when source_kind='photo' then id::text||'/original.'||case photo_mime when 'image/png' then 'png' else 'jpg' end else null end);
grant insert(source_kind) on public.crm_service_card_imports to authenticated;
-- Existing storage RLS refers to photo_path; a manual record has NULL path, so cannot authorize a storage upload.
create or replace function public.crm_confirm_service_card(p_card_id uuid,p_existing_customer_id uuid default null,p_allow_shared boolean default false)
returns uuid language plpgsql security invoker set search_path='' as $$
declare a public.crm_service_card_imports%rowtype; c jsonb; v jsonb; cv jsonb; uidv uuid; result uuid; nm text; ph text; alt text; ct text; inst date; ws date; we date; v_kind text; v_date date; v_charge text; v_work text; v_parts text; v_notes text; months integer; lastv date; nextv date; paidv text; paiddate date; curr date := (now() at time zone 'Asia/Kolkata')::date;
begin
 uidv:=auth.uid();
 if uidv is null or not exists(select 1 from public.crm_user_roles r where r.user_id=uidv and r.role='owner') then raise exception 'Owner approval required' using errcode='42501'; end if;
 select * into a from public.crm_service_card_imports where id=p_card_id;
 if not found then raise exception 'Card not found'; end if;
 if a.status='imported' then return a.customer_id; end if;
 select * into a from public.crm_service_card_imports where id=p_card_id for update;
 if not found then select * into a from public.crm_service_card_imports where id=p_card_id; if a.status='imported' then return a.customer_id; end if; raise exception 'Card unavailable'; end if;
 if a.status='imported' then return a.customer_id; end if;
 if a.source_kind='photo' and not exists(select 1 from storage.objects o where o.bucket_id='crm-service-card-photos' and o.name=a.photo_path) then raise exception 'Original card photo missing; retry photo upload first'; end if;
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
 -- Reviewed dates, never guess an unknown future due date.
 if nullif(c->>'lastService','') is not null then
  if (c->>'lastService') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid last service date'; end if; lastv:=(c->>'lastService')::date;
 end if;
 if nullif(c->>'nextService','') is not null then
  if (c->>'nextService') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid next service date'; end if; nextv:=(c->>'nextService')::date;
 end if;
 -- Explicit completed service visits establish the last actual service, not installation/AMC payment.
 for v in select value from jsonb_array_elements(c->'visits') loop
  if coalesce(v->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid visit date'; end if;
  v_date:=(v->>'date')::date;
  if v_date<'1900-01-01' or v_date>curr then raise exception 'Historical visit must be on or before today'; end if;
  if v->>'kind' in ('Free Service','One-time Service') then lastv:=greatest(lastv,v_date); end if;
 end loop;
 if lastv is not null and (lastv<'1900-01-01' or lastv>curr or (inst is not null and lastv<inst)) then raise exception 'Verify historical last service date'; end if;
 if nextv is not null and (nextv<'1900-01-01' or nextv>'2100-12-31' or nextv<coalesce(lastv,inst,'1900-01-01'::date)) then raise exception 'Next service before last service or installation'; end if;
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
  v_notes:=concat_ws(E'\n',nullif(c->>'note',''),case when alt<>'' then 'Alternate mobile on historical card (not verified for messages): '||alt end,'Historical '||a.source_kind||' entry: '||a.id::text);
  insert into public.customers(name,phone,address,area,model,customer_type,customer_status,installation_date,warranty_start_date,warranty_expiry_date,last_service_date,next_service_date,notes)
  values(nm,ph,nullif(c->>'address',''),nullif(c->>'area',''),nullif(c->>'model',''),ct,'Active',inst,ws,we,lastv,nextv,v_notes) returning id into result;
 end if;
 for v in select value from jsonb_array_elements(c->'visits') loop
  v_kind:=coalesce(v->>'kind','');v_work:=btrim(coalesce(v->>'work',''));v_parts:=coalesce(v->>'parts','');v_charge:=coalesce(v->>'charged','');
  if v_kind not in ('Installation','Free Service','One-time Service','AMC Contract','Other') or coalesce(v->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or v_work='' or length(v_work)>500 or length(v_parts)>200 or v_charge !~ '^([0-9]{1,7}(\.[0-9]{1,2})?)?$' then raise exception 'Verify service history rows'; end if;
  v_date:=(v->>'date')::date; if v_date<'1900-01-01' or v_date>'2100-12-31' then raise exception 'Invalid visit date';end if;
  if exists(select 1 from public.service_history h where h.customer_id=result and h.service_date=v_date and coalesce(h.work_done,'')=v_work and coalesce(h.parts_replaced,'')=v_parts) then raise exception 'Matching historical service already exists; review duplicate before importing';end if;
  paidv:=coalesce(v->>'paid','');paiddate:=null;
  if paidv !~ '^([0-9]{1,7}(\.[0-9]{1,2})?)?$' then raise exception 'Invalid historical received amount'; end if;
  if paidv<>'' and v_charge<>'' and paidv::numeric>v_charge::numeric then raise exception 'Received amount exceeds written charge'; end if;
  if nullif(v->>'paidDate','') is not null then
   if (v->>'paidDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid payment date'; end if;
   paiddate:=(v->>'paidDate')::date;
  end if;
  if (paidv<>'' and paidv::numeric>0 and (paiddate is null or paiddate<'1900-01-01' or paiddate>curr)) or (paiddate is not null and (paidv='' or paidv::numeric<=0)) then raise exception 'Verify historical payment date'; end if;
  v_notes:='Imported from historical '||a.source_kind||' entry '||a.id::text||case when v_charge<>'' then '; amount written: INR '||v_charge else '' end||case when paidv<>'' then '; received as recorded: INR '||paidv||coalesce(' on '||paiddate::text,'') else '; payment unverified' end;
  insert into public.service_history(customer_id,service_date,service_type,work_done,parts_replaced,service_charge,paid_amount,pending_amount,next_service_date,notes) values(result,v_date,v_kind,v_work,nullif(v_parts,''),null,null,null,null,v_notes);
 end loop;
 update public.crm_service_card_imports set status='imported',customer_id=result,imported_at=now(),imported_by=uidv where id=a.id;
 return result;
end; $$;
revoke all on function public.crm_confirm_service_card(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.crm_confirm_service_card(uuid,uuid,boolean) to authenticated;
commit;
