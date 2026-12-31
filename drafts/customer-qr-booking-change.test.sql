begin;
create temporary table customers(id uuid primary key,name text,phone text,customer_status text);
create temporary table bookings(id bigint primary key,customer_id uuid,scheduled_date date,service_status text,service_charge numeric,paid_amount numeric,pending_amount numeric,notes text,technician_id bigint);
insert into customers values ('10000000-0000-0000-0000-000000000001','Demo Alpha','+91 9000000001','Active'),('10000000-0000-0000-0000-000000000002','Demo Beta','9000000002','Active');
insert into bookings values(1,'10000000-0000-0000-0000-000000000001',current_date+5,'pending',950,400,550,'Existing office note',9),(2,'10000000-0000-0000-0000-000000000001',current_date,'completed',500,500,0,'Complete',9),(3,'10000000-0000-0000-0000-000000000001',current_date,'in_progress',0,0,0,'Started',9),(4,'10000000-0000-0000-0000-000000000002',current_date+1,'pending',0,0,0,'Other customer',null);
grant select on bookings to service_role;
create temp table customer_booking_change_requests(
 request_id uuid primary key,
 customer_id uuid not null references pg_temp.customers(id) on delete cascade,
 booking_id bigint not null references pg_temp.bookings(id) on delete cascade,
 kind text not null check(kind in ('cancel','reschedule')),
 reason text not null check(length(reason) between 1 and 500),
 preferred_date date,
 created_at timestamptz not null default now()
);
alter table pg_temp.customer_booking_change_requests enable row level security;
revoke all on pg_temp.customer_booking_change_requests from public,anon,authenticated;


create or replace function pg_temp.crm_request_verified_booking_change_internal(
 p_request_id uuid,p_verified_phone text,p_verified_name text,p_booking_id bigint,p_kind text,p_reason text,p_preferred_date date default null
) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare
 phone10 text; cname text; matched uuid; matches integer; b record; receipt record;
 today date:=(current_timestamp at time zone 'Asia/Kolkata')::date;
 reason_text text:=btrim(coalesce(p_reason,''));
 marker text;
begin
 if current_setting('role',true) is distinct from 'service_role' then raise exception 'Server access only' using errcode='42501'; end if;
 if p_request_id is null or p_booking_id is null or p_booking_id<=0 or p_kind is null or p_kind not in ('cancel','reschedule')
    or length(reason_text) not between 1 and 500
    or (p_kind='cancel' and p_preferred_date is not null)
    or (p_kind='reschedule' and (p_preferred_date is null or p_preferred_date<today or p_preferred_date>today+90)) then
   return jsonb_build_object('status','invalid_request');
 end if;
 phone10:=regexp_replace(coalesce(p_verified_phone,''),'[^0-9]','','g');
 if phone10 ~ '^91[6-9][0-9]{9}$' then phone10:=right(phone10,10); end if;
 cname:=lower(regexp_replace(trim(coalesce(p_verified_name,'')),'[[:space:]]+',' ','g'));
 if phone10 !~ '^[6-9][0-9]{9}$' or cname='' or length(cname)>150 then return jsonb_build_object('status','invalid_request'); end if;
 select count(*)::integer,(array_agg(c.id order by c.id))[1] into matches,matched
 from pg_temp.customers c where regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') in (phone10,'91'||phone10,'0'||phone10)
 and lower(regexp_replace(trim(coalesce(c.name,'')),'[[:space:]]+',' ','g'))=cname and lower(trim(coalesce(c.customer_status,'')))='active';
 if matches<>1 then return jsonb_build_object('status','contact_office'); end if;
 perform pg_advisory_xact_lock(hashtextextended('mwp-customer-qr:'||matched::text,0));
 perform 1 from pg_temp.customers c where c.id=matched and lower(trim(coalesce(c.customer_status,'')))='active'
 and regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') in (phone10,'91'||phone10,'0'||phone10)
 and lower(regexp_replace(trim(coalesce(c.name,'')),'[[:space:]]+',' ','g'))=cname for share;
 if not found then return jsonb_build_object('status','contact_office'); end if;
 select * into b from pg_temp.bookings where id=p_booking_id and customer_id=matched for update;
 if not found then return jsonb_build_object('status','contact_office'); end if;
 select r.customer_id,r.booking_id,r.kind into receipt from pg_temp.customer_booking_change_requests r where r.request_id=p_request_id;
 if found then
   if receipt.customer_id is distinct from matched or receipt.booking_id is distinct from p_booking_id or receipt.kind is distinct from p_kind then
     return jsonb_build_object('status','invalid_request');
   end if;
   return jsonb_build_object('status','already_received');
 end if;
 if lower(trim(coalesce(b.service_status,''))) not in ('pending','assigned') then return jsonb_build_object('status','contact_office'); end if;
 if (select count(*) from pg_temp.customer_booking_change_requests r where r.customer_id=matched and r.created_at>now()-interval '24 hours')>=3 then
   return jsonb_build_object('status','contact_office');
 end if;
 if exists(select 1 from pg_temp.customer_booking_change_requests r where r.booking_id=p_booking_id and r.customer_id=matched and r.kind=p_kind and r.reason=reason_text and r.preferred_date is not distinct from p_preferred_date and r.created_at>now()-interval '24 hours') then
   return jsonb_build_object('status','already_received');
 end if;
 marker:=case p_kind when 'cancel' then 'Customer QR: CANCELLATION REQUESTED (not cancelled)' else 'Customer QR: RESCHEDULE REQUESTED (not confirmed)' end;
 insert into pg_temp.customer_booking_change_requests(request_id,customer_id,booking_id,kind,reason,preferred_date)
 values(p_request_id,matched,p_booking_id,p_kind,reason_text,p_preferred_date);
 -- Existing CRM shows booking notes. Keep state, payments, date, technician and stock untouched.
 update pg_temp.bookings set notes=concat_ws(E'\n\n',nullif(notes,''),concat(marker,E'\nReason: ',reason_text,
   case when p_preferred_date is not null then E'\nPreferred date: '||p_preferred_date::text else '' end))
 where id=p_booking_id and customer_id=matched;
 return jsonb_build_object('status','received');
exception when unique_violation then return jsonb_build_object('status','retry');
end $fn$;
revoke all on function pg_temp.crm_request_verified_booking_change_internal(uuid,text,text,bigint,text,text,date) from public,anon,authenticated;
grant execute on function pg_temp.crm_request_verified_booking_change_internal(uuid,text,text,bigint,text,text,date) to service_role;
create or replace function pg_temp.crm_request_verified_booking_change(
 p_request_id uuid,p_verified_phone text,p_verified_name text,p_booking_id bigint,p_kind text,p_reason text,p_preferred_date date default null
) returns jsonb language sql security invoker set search_path='' as $wrap$
 select pg_temp.crm_request_verified_booking_change_internal(p_request_id,p_verified_phone,p_verified_name,p_booking_id,p_kind,p_reason,p_preferred_date)
$wrap$;
revoke all on function pg_temp.crm_request_verified_booking_change(uuid,text,text,bigint,text,text,date) from public,anon,authenticated;
grant execute on function pg_temp.crm_request_verified_booking_change(uuid,text,text,bigint,text,text,date) to service_role;

do $$ begin
 if has_function_privilege('anon','pg_temp.crm_request_verified_booking_change(uuid,text,text,bigint,text,text,date)','execute') or has_function_privilege('authenticated','pg_temp.crm_request_verified_booking_change(uuid,text,text,bigint,text,text,date)','execute') then raise exception 'unexpected client privilege'; end if;
end $$;
set local role service_role;
do $$ declare result jsonb; d date:=(current_timestamp at time zone 'Asia/Kolkata')::date; begin
result:=pg_temp.crm_request_verified_booking_change('20000000-0000-0000-0000-000000000001','9000000001','Demo Alpha',1,'cancel','Schedule conflict',null);
if result->>'status'<>'received' then raise exception 'cancel request failed: %',result; end if;
if not exists(select 1 from pg_temp.bookings where id=1 and notes like '%CANCELLATION REQUESTED (not cancelled)%' and notes like '%Existing office note%' and service_status='pending' and service_charge=950 and paid_amount=400 and pending_amount=550 and technician_id=9 and scheduled_date=current_date+5) then raise exception 'booking state altered'; end if;
result:=pg_temp.crm_request_verified_booking_change('20000000-0000-0000-0000-000000000001','9000000001','Demo Alpha',1,'cancel','Schedule conflict',null);
if result->>'status'<>'already_received' then raise exception 'retry duplicate not blocked'; end if;
result:=pg_temp.crm_request_verified_booking_change('20000000-0000-0000-0000-000000000002','9000000001','Demo Alpha',1,'cancel','Schedule conflict',null);
if result->>'status'<>'already_received' then raise exception 'same request duplicate not blocked'; end if;
result:=pg_temp.crm_request_verified_booking_change('20000000-0000-0000-0000-000000000003','9000000001','Demo Alpha',1,'reschedule','New day',d+7);
if result->>'status'<>'received' or not exists(select 1 from pg_temp.bookings where id=1 and scheduled_date=current_date+5 and notes like '%RESCHEDULE REQUESTED (not confirmed)%') then raise exception 'reschedule did not remain request'; end if;
result:=pg_temp.crm_request_verified_booking_change('20000000-0000-0000-0000-000000000004','9000000002','Demo Beta',1,'cancel','Test',null);
if result->>'status'<>'contact_office' then raise exception 'cross customer access'; end if;
result:=pg_temp.crm_request_verified_booking_change('20000000-0000-0000-0000-000000000005','9000000001','Demo Alpha',2,'cancel','Test',null);
if result->>'status'<>'contact_office' then raise exception 'completed accepted'; end if;
result:=pg_temp.crm_request_verified_booking_change('20000000-0000-0000-0000-000000000006','9000000001','Demo Alpha',3,'reschedule','Test',d+2);
if result->>'status'<>'contact_office' then raise exception 'in progress accepted'; end if;
result:=pg_temp.crm_request_verified_booking_change('20000000-0000-0000-0000-000000000007','9000000001','Demo Alpha',1,'reschedule','Test',d-1);
if result->>'status'<>'invalid_request' then raise exception 'past date accepted'; end if;
result:=pg_temp.crm_request_verified_booking_change('20000000-0000-0000-0000-000000000008','9000000001','Demo Alpha',1,'cancel','',null);
if result->>'status'<>'invalid_request' then raise exception 'empty reason accepted'; end if;
result:=pg_temp.crm_request_verified_booking_change('20000000-0000-0000-0000-000000000001','9000000002','Demo Beta',4,'cancel','Test',null);
if result->>'status'<>'invalid_request' then raise exception 'cross-customer request id accepted'; end if;
if not exists(select 1 from pg_temp.bookings where id=4 and notes='Other customer') then raise exception 'other customer booking changed'; end if;
end $$;
reset role;
rollback;
select '13 synthetic booking change checks PASS; rolled back' as result;