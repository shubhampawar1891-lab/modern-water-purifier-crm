-- DRAFT ONLY. Call via verified WhatsApp server session; never directly from a browser.
begin;
create table if not exists crm_private.customer_booking_change_requests(
 request_id uuid primary key,
 customer_id uuid not null references public.customers(id) on delete cascade,
 booking_id bigint not null references public.bookings(id) on delete cascade,
 kind text not null check(kind in ('cancel','reschedule')),
 reason text not null check(length(reason) between 1 and 500),
 preferred_date date,
 created_at timestamptz not null default now()
);
alter table crm_private.customer_booking_change_requests enable row level security;
revoke all on crm_private.customer_booking_change_requests from public,anon,authenticated;
grant usage on schema crm_private to service_role;

create or replace function crm_private.crm_request_verified_booking_change(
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
 from public.customers c where regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') in (phone10,'91'||phone10,'0'||phone10)
 and lower(regexp_replace(trim(coalesce(c.name,'')),'[[:space:]]+',' ','g'))=cname and lower(trim(coalesce(c.customer_status,'')))='active';
 if matches<>1 then return jsonb_build_object('status','contact_office'); end if;
 perform pg_advisory_xact_lock(hashtextextended('mwp-customer-qr:'||matched::text,0));
 perform 1 from public.customers c where c.id=matched and lower(trim(coalesce(c.customer_status,'')))='active'
 and regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') in (phone10,'91'||phone10,'0'||phone10)
 and lower(regexp_replace(trim(coalesce(c.name,'')),'[[:space:]]+',' ','g'))=cname for share;
 if not found then return jsonb_build_object('status','contact_office'); end if;
 select * into b from public.bookings where id=p_booking_id and customer_id=matched for update;
 if not found then return jsonb_build_object('status','contact_office'); end if;
 select r.customer_id,r.booking_id,r.kind into receipt from crm_private.customer_booking_change_requests r where r.request_id=p_request_id;
 if found then
   if receipt.customer_id is distinct from matched or receipt.booking_id is distinct from p_booking_id or receipt.kind is distinct from p_kind then
     return jsonb_build_object('status','invalid_request');
   end if;
   return jsonb_build_object('status','already_received');
 end if;
 if lower(trim(coalesce(b.service_status,''))) not in ('pending','assigned') then return jsonb_build_object('status','contact_office'); end if;
 if (select count(*) from crm_private.customer_booking_change_requests r where r.customer_id=matched and r.created_at>now()-interval '24 hours')>=3 then
   return jsonb_build_object('status','contact_office');
 end if;
 if exists(select 1 from crm_private.customer_booking_change_requests r where r.booking_id=p_booking_id and r.customer_id=matched and r.kind=p_kind and r.reason=reason_text and r.preferred_date is not distinct from p_preferred_date and r.created_at>now()-interval '24 hours') then
   return jsonb_build_object('status','already_received');
 end if;
 marker:=case p_kind when 'cancel' then 'Customer QR: CANCELLATION REQUESTED (not cancelled)' else 'Customer QR: RESCHEDULE REQUESTED (not confirmed)' end;
 insert into crm_private.customer_booking_change_requests(request_id,customer_id,booking_id,kind,reason,preferred_date)
 values(p_request_id,matched,p_booking_id,p_kind,reason_text,p_preferred_date);
 -- Existing CRM shows booking notes. Keep state, payments, date, technician and stock untouched.
 update public.bookings set notes=concat_ws(E'\n\n',nullif(notes,''),concat(marker,E'\nReason: ',reason_text,
   case when p_preferred_date is not null then E'\nPreferred date: '||p_preferred_date::text else '' end))
 where id=p_booking_id and customer_id=matched;
 return jsonb_build_object('status','received');
exception when unique_violation then return jsonb_build_object('status','retry');
end $fn$;
revoke all on function crm_private.crm_request_verified_booking_change(uuid,text,text,bigint,text,text,date) from public,anon,authenticated;
grant execute on function crm_private.crm_request_verified_booking_change(uuid,text,text,bigint,text,text,date) to service_role;
create or replace function public.crm_request_verified_booking_change(
 p_request_id uuid,p_verified_phone text,p_verified_name text,p_booking_id bigint,p_kind text,p_reason text,p_preferred_date date default null
) returns jsonb language sql security invoker set search_path='' as $wrap$
 select crm_private.crm_request_verified_booking_change(p_request_id,p_verified_phone,p_verified_name,p_booking_id,p_kind,p_reason,p_preferred_date)
$wrap$;
revoke all on function public.crm_request_verified_booking_change(uuid,text,text,bigint,text,text,date) from public,anon,authenticated;
grant execute on function public.crm_request_verified_booking_change(uuid,text,text,bigint,text,text,date) to service_role;
commit;
