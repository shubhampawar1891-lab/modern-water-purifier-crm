begin;
create temporary table customers(id uuid primary key,name text,phone text,customer_status text);
create temporary table bookings(id bigint generated always as identity primary key,customer_id uuid,work_type text,booking_date date,scheduled_date date,service_status text,service_charge numeric,paid_amount numeric,pending_amount numeric,notes text,technician_id bigint,booking_source text);
insert into customers values ('10000000-0000-0000-0000-000000000001','Demo Alpha','+91 9000000001','Active'),('10000000-0000-0000-0000-000000000002','Demo Beta','9000000002','Active'),('10000000-0000-0000-0000-000000000003','Demo Retired','9000000003','Inactive');

grant select on bookings to service_role;
create temp table customer_portal_request_receipts (
 request_id uuid primary key,
 customer_id uuid not null references pg_temp.customers(id) on delete cascade,
 booking_id bigint references pg_temp.bookings(id) on delete set null,
 created_at timestamptz not null default now()
);
alter table pg_temp.customer_portal_request_receipts enable row level security;
revoke all on pg_temp.customer_portal_request_receipts from public,anon,authenticated;


create or replace function pg_temp.crm_verified_booking_internal(
 p_request_id uuid,p_verified_phone text,p_verified_name text,
 p_issue text,p_details text,p_preferred_date date default null
) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare
 phone10 text; cname text; matched uuid; match_count integer;
 existing_receipt record; existing_id bigint; new_id bigint; issue_label text;
 local_today date := (current_timestamp at time zone 'Asia/Kolkata')::date;
 details_text text:=btrim(coalesce(p_details,''));
begin
 if current_setting('role',true) is distinct from 'service_role' then
   raise exception 'Server access only' using errcode='42501';
 end if;
 if p_request_id is null or length(details_text)>500 then
   return jsonb_build_object('status','invalid_request');
 end if;
 phone10:=regexp_replace(coalesce(p_verified_phone,''),'[^0-9]','','g');
 if phone10 ~ '^91[6-9][0-9]{9}$' then phone10:=right(phone10,10); end if;
 cname:=lower(regexp_replace(trim(coalesce(p_verified_name,'')),'[[:space:]]+',' ','g'));
 if phone10 !~ '^[6-9][0-9]{9}$' or cname='' or length(cname)>150 then
   return jsonb_build_object('status','invalid_request');
 end if;
 issue_label:=case p_issue when 'no_water' then 'No water' when 'low_flow' then 'Low water flow'
   when 'leak' then 'Water leakage' when 'taste' then 'Taste or smell'
   when 'power' then 'Not powering on' when 'noise' then 'Unusual noise'
   when 'routine' then 'Routine service or filter change' when 'other' then 'Other problem' else null end;
 if issue_label is null or (p_issue='other' and details_text='') or
    (p_preferred_date is not null and (p_preferred_date<local_today or p_preferred_date>local_today+90)) then
   return jsonb_build_object('status','invalid_request');
 end if;
 -- Never guess which machine belongs to a shared name/number. Office handles ambiguous identities.
 select count(*)::integer,(array_agg(c.id order by c.id))[1]
 into match_count,matched from pg_temp.customers c
 where regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') in (phone10,'91'||phone10,'0'||phone10)
 and lower(regexp_replace(trim(coalesce(c.name,'')),'[[:space:]]+',' ','g'))=cname
 and lower(trim(coalesce(c.customer_status,'')))='active';
 if match_count<>1 then return jsonb_build_object('status','contact_office'); end if;
 -- Serialize all requests from this customer. Recheck verified identity after locking.
 perform pg_advisory_xact_lock(hashtextextended('mwp-customer-qr:'||matched::text,0));
 perform 1 from pg_temp.customers c where c.id=matched and lower(trim(coalesce(c.customer_status,'')))='active'
 and regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') in (phone10,'91'||phone10,'0'||phone10)
 and lower(regexp_replace(trim(coalesce(c.name,'')),'[[:space:]]+',' ','g'))=cname for share;
 if not found then return jsonb_build_object('status','contact_office'); end if;
 select r.customer_id,r.booking_id into existing_receipt from pg_temp.customer_portal_request_receipts r where r.request_id=p_request_id;
 if found then
   if existing_receipt.customer_id is distinct from matched then return jsonb_build_object('status','invalid_request'); end if;
   if existing_receipt.booking_id is null then return jsonb_build_object('status','contact_office'); end if;
   return jsonb_build_object('status','already_received','booking_id',existing_receipt.booking_id);
 end if;
 select b.id into existing_id from pg_temp.bookings b
 where b.customer_id=matched and b.booking_source='Customer QR' and lower(trim(coalesce(b.service_status,''))) in ('pending','assigned','in-progress','in_progress')
 order by b.id desc limit 1;
 if existing_id is not null then
   insert into pg_temp.customer_portal_request_receipts(request_id,customer_id,booking_id) values(p_request_id,matched,existing_id);
   return jsonb_build_object('status','already_pending','booking_id',existing_id);
 end if;
 -- No technician, price, payment, due date or confirmed appointment from the customer.
 -- Madam selects final service type/date/technician; a requested date isn't a confirmation.
 insert into pg_temp.bookings(customer_id,work_type,booking_date,scheduled_date,service_status,service_charge,paid_amount,pending_amount,notes,technician_id,booking_source)
 values(matched,'Other',local_today,null,'pending',0,0,0,
   concat('Customer QR request: ', issue_label, case when details_text<>'' then E'\nDetails: '||details_text else '' end,
     case when p_preferred_date is not null then E'\nPreferred date (not confirmed): '||p_preferred_date::text else E'\nOffice to confirm service date' end),
 null,'Customer QR') returning id into new_id;
 insert into pg_temp.customer_portal_request_receipts(request_id,customer_id,booking_id) values(p_request_id,matched,new_id);
 return jsonb_build_object('status','received','booking_id',new_id);
exception when unique_violation then
 -- Atomic rollback if request identifiers collide; never create a duplicate.
 return jsonb_build_object('status','retry');
end $fn$;
revoke all on function pg_temp.crm_verified_booking_internal(uuid,text,text,text,text,date) from public,anon,authenticated;
grant execute on function pg_temp.crm_verified_booking_internal(uuid,text,text,text,text,date) to service_role;

create or replace function pg_temp.crm_create_verified_customer_booking(
 p_request_id uuid,p_verified_phone text,p_verified_name text,p_issue text,p_details text,p_preferred_date date default null
) returns jsonb language sql security invoker set search_path='' as $wrap$
 select pg_temp.crm_verified_booking_internal(p_request_id,p_verified_phone,p_verified_name,p_issue,p_details,p_preferred_date)
$wrap$;
revoke all on function pg_temp.crm_create_verified_customer_booking(uuid,text,text,text,text,date) from public,anon,authenticated;
grant execute on function pg_temp.crm_create_verified_customer_booking(uuid,text,text,text,text,date) to service_role;
do $$ begin
if has_function_privilege('anon','pg_temp.crm_create_verified_customer_booking(uuid,text,text,text,text,date)','execute') or has_function_privilege('authenticated','pg_temp.crm_create_verified_customer_booking(uuid,text,text,text,text,date)','execute') then raise exception 'unexpected client privilege'; end if;
end $$;
set local role service_role;
do $$ declare result jsonb; d date:=(current_timestamp at time zone 'Asia/Kolkata')::date; begin
result:=pg_temp.crm_create_verified_customer_booking('20000000-0000-0000-0000-000000000001','9000000001','Demo Alpha','leak','Test water leakage',d+2);
if result->>'status'<>'received' then raise exception 'expected received: %',result; end if;
if not exists(select 1 from pg_temp.bookings where customer_id='10000000-0000-0000-0000-000000000001' and booking_source='Customer QR' and service_status='pending' and technician_id is null and scheduled_date is null and service_charge=0 and paid_amount=0) then raise exception 'booking defaults incorrect'; end if;
result:=pg_temp.crm_create_verified_customer_booking('20000000-0000-0000-0000-000000000001','9000000001','Demo Alpha','leak','Test water leakage',d+2);
if result->>'status'<>'already_received' then raise exception 'duplicate not blocked: %',result; end if;
result:=pg_temp.crm_create_verified_customer_booking('20000000-0000-0000-0000-000000000002','9000000001','Demo Alpha','routine','',null);
if result->>'status'<>'already_pending' then raise exception 'active duplicate not blocked'; end if;
result:=pg_temp.crm_create_verified_customer_booking('20000000-0000-0000-0000-000000000003','9000000002','Demo Alpha','leak','',null);
if result->>'status'<>'contact_office' then raise exception 'wrong phone/name matched'; end if;
result:=pg_temp.crm_create_verified_customer_booking('20000000-0000-0000-0000-000000000001','9000000002','Demo Beta','leak','',null);
if result->>'status'<>'invalid_request' then raise exception 'ID collision leaked other booking'; end if;
result:=pg_temp.crm_create_verified_customer_booking('20000000-0000-0000-0000-000000000004','9000000002','Demo Beta','other','',null);
if result->>'status'<>'invalid_request' then raise exception 'missing details not blocked'; end if;
result:=pg_temp.crm_create_verified_customer_booking('20000000-0000-0000-0000-000000000005','9000000002','Demo Beta','leak','',d-1);
if result->>'status'<>'invalid_request' then raise exception 'past date not blocked'; end if;
result:=pg_temp.crm_create_verified_customer_booking('20000000-0000-0000-0000-000000000006','9000000003','Demo Retired','leak','',null);
if result->>'status'<>'contact_office' then raise exception 'inactive customer accepted'; end if;
if (select count(*) from pg_temp.bookings)<>1 then raise exception 'unexpected booking count'; end if;
end $$;
reset role;
rollback;
select '10 synthetic transaction checks passed; rolled back' as result;