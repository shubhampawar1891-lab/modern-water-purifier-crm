-- DRAFT ONLY: run only after reviewed WhatsApp verification integration and isolated tests.
-- Client never calls this RPC; only a trusted Edge Function may call it after
-- independently validating a customer OTP/session and deriving verified phone + name.
begin;
create table if not exists crm_private.customer_portal_request_receipts (
 request_id uuid primary key,
 customer_id uuid not null references public.customers(id) on delete cascade,
 booking_id bigint references public.bookings(id) on delete set null,
 created_at timestamptz not null default now()
);
alter table crm_private.customer_portal_request_receipts enable row level security;
revoke all on crm_private.customer_portal_request_receipts from public,anon,authenticated;
grant usage on schema crm_private to service_role;

create or replace function crm_private.crm_create_verified_customer_booking(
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
 into match_count,matched from public.customers c
 where regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') in (phone10,'91'||phone10,'0'||phone10)
 and lower(regexp_replace(trim(coalesce(c.name,'')),'[[:space:]]+',' ','g'))=cname
 and lower(trim(coalesce(c.customer_status,'')))='active';
 if match_count<>1 then return jsonb_build_object('status','contact_office'); end if;
 -- Serialize all requests from this customer. Recheck verified identity after locking.
 perform pg_advisory_xact_lock(hashtextextended('mwp-customer-qr:'||matched::text,0));
 perform 1 from public.customers c where c.id=matched and lower(trim(coalesce(c.customer_status,'')))='active'
 and regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') in (phone10,'91'||phone10,'0'||phone10)
 and lower(regexp_replace(trim(coalesce(c.name,'')),'[[:space:]]+',' ','g'))=cname for share;
 if not found then return jsonb_build_object('status','contact_office'); end if;
 select r.customer_id,r.booking_id into existing_receipt from crm_private.customer_portal_request_receipts r where r.request_id=p_request_id;
 if found then
   if existing_receipt.customer_id is distinct from matched then return jsonb_build_object('status','invalid_request'); end if;
   if existing_receipt.booking_id is null then return jsonb_build_object('status','contact_office'); end if;
   return jsonb_build_object('status','already_received','booking_id',existing_receipt.booking_id);
 end if;
 select b.id into existing_id from public.bookings b
 where b.customer_id=matched and b.booking_source='Customer QR' and lower(trim(coalesce(b.service_status,''))) in ('pending','assigned','in-progress','in_progress')
 order by b.id desc limit 1;
 if existing_id is not null then
   insert into crm_private.customer_portal_request_receipts(request_id,customer_id,booking_id) values(p_request_id,matched,existing_id);
   return jsonb_build_object('status','already_pending','booking_id',existing_id);
 end if;
 -- No technician, price, payment, due date or confirmed appointment from the customer.
 -- Madam selects final service type/date/technician; a requested date isn't a confirmation.
 insert into public.bookings(customer_id,work_type,booking_date,scheduled_date,service_status,service_charge,paid_amount,pending_amount,notes,technician_id,booking_source)
 values(matched,'Other',local_today,null,'pending',0,0,0,
   concat('Customer QR request: ', issue_label, case when details_text<>'' then E'\nDetails: '||details_text else '' end,
     case when p_preferred_date is not null then E'\nPreferred date (not confirmed): '||p_preferred_date::text else E'\nOffice to confirm service date' end),
 null,'Customer QR') returning id into new_id;
 insert into crm_private.customer_portal_request_receipts(request_id,customer_id,booking_id) values(p_request_id,matched,new_id);
 return jsonb_build_object('status','received','booking_id',new_id);
exception when unique_violation then
 -- Atomic rollback if request identifiers collide; never create a duplicate.
 return jsonb_build_object('status','retry');
end $fn$;
revoke all on function crm_private.crm_create_verified_customer_booking(uuid,text,text,text,text,date) from public,anon,authenticated;
grant execute on function crm_private.crm_create_verified_customer_booking(uuid,text,text,text,text,date) to service_role;

create or replace function public.crm_create_verified_customer_booking(
 p_request_id uuid,p_verified_phone text,p_verified_name text,p_issue text,p_details text,p_preferred_date date default null
) returns jsonb language sql security invoker set search_path='' as $wrap$
 select crm_private.crm_create_verified_customer_booking(p_request_id,p_verified_phone,p_verified_name,p_issue,p_details,p_preferred_date)
$wrap$;
revoke all on function public.crm_create_verified_customer_booking(uuid,text,text,text,text,date) from public,anon,authenticated;
grant execute on function public.crm_create_verified_customer_booking(uuid,text,text,text,text,date) to service_role;
commit;
