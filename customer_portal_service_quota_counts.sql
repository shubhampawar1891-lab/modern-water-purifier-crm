-- Read-only service quota totals for the server-only customer portal.
-- Current business policy: exactly 2 included new-machine warranty services.
CREATE OR REPLACE FUNCTION crm_private.crm_customer_portal_snapshot(p_verified_phone text, p_customer_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare phone10 text; cname text; result jsonb;
begin
 if current_setting('role',true) is distinct from 'service_role' then
  raise exception 'Server access only' using errcode='42501';
 end if;
 phone10:=regexp_replace(coalesce(p_verified_phone,''),'[^0-9]','','g');
 if phone10 ~ '^91[6-9][0-9]{9}$' then phone10:=right(phone10,10); end if;
 if phone10 !~ '^[6-9][0-9]{9}$' then return '[]'::jsonb; end if;
 cname:=lower(regexp_replace(trim(coalesce(p_customer_name,'')),'[[:space:]]+',' ','g'));
 if cname='' or length(cname)>150 then return '[]'::jsonb; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'name',c.name,'brand',c.ro_brand,'model',c.model,'installation_date',c.installation_date,
  'last_service_date',c.last_service_date,'next_service_date',c.next_service_date,
  'warranty_start_date',c.warranty_start_date,'warranty_expiry_date',c.warranty_expiry_date,
  'warranty_included_services',case when c.warranty_start_date is not null and c.warranty_expiry_date>=c.warranty_start_date then 2 else null end,
  'warranty_completed_services',case when c.warranty_start_date is not null and c.warranty_expiry_date>=c.warranty_start_date then (select count(*) from public.bookings wb where wb.customer_id=c.id and wb.work_type='Warranty Service' and wb.service_status='completed' and wb.completed_date between c.warranty_start_date and c.warranty_expiry_date) else null end,
  'amc',coalesce((select jsonb_agg(jsonb_build_object('type',a.contract_type,'start_date',a.start_date,'end_date',a.end_date,'included_services',a.included_services,'completed_services',(select count(*) from public.bookings ab where ab.customer_id=c.id and ab.amc_contract_id=a.id and ab.service_status='completed' and ab.work_type='AMC Service'),'total',a.amount,'paid',a.paid_amount,'pending',a.pending_amount) order by a.start_date desc,a.id desc) from public.amc_contracts a where a.customer_id=c.id),'[]'::jsonb),
  'services',coalesce((select jsonb_agg(jsonb_build_object(
    'booking_id',b.id,'service_date',b.completed_date,'service_type',b.work_type,
    'problem',coalesce(nullif(r.problem_reported,''),h.problem_reported),
    'work_done',coalesce(nullif(r.work_done,''),h.work_done),
    'parts_replaced',coalesce(nullif(r.parts_replaced,''),h.parts_replaced),
    'next_service_date',coalesce(r.next_service_date,h.next_service_date),
    'service_charge',coalesce(b.service_charge,0),'paid',coalesce(b.paid_amount,0),'pending',coalesce(b.pending_amount,0),
    'materials',coalesce((select jsonb_agg(jsonb_build_object('name',x->>'name','quantity',x->'quantity','unit',x->>'unit')) from jsonb_array_elements(coalesce(u.items,'[]'::jsonb)) x),'[]'::jsonb),
    'digital_bill',case when d.id is null then null else jsonb_build_object('number',d.doc_number,'date',d.document_date,'total',d.total,'paid',coalesce(bp.paid,0),'pending',greatest(d.total-coalesce(bp.paid,0),0),'items',coalesce((select jsonb_agg(jsonb_build_object('description',i->>'description','quantity',i->'quantity','unit',i->>'unit','rate',i->'rate','discount',i->'discount','amount',i->'amount')) from jsonb_array_elements(d.items) i),'[]'::jsonb)) end,
    'bill_photo_count',(select count(*) from storage.objects o where o.bucket_id='crm-service-bill-photos' and split_part(o.name,'/',1)=b.id::text)
   ) order by b.completed_date desc nulls last,b.id desc)
   from public.bookings b
   left join public.service_history h on h.booking_id=b.id and h.customer_id=c.id
   left join crm_private.technician_reports r on r.booking_id=b.id and r.technician_id=b.technician_id
   left join public.crm_booking_material_usage u on u.booking_id=b.id and u.customer_id=c.id and u.state in ('deducted','digital')
   left join public.crm_billing_documents d on d.id=u.billing_document_id and d.customer_id=c.id and d.doc_type='bill'
   left join lateral (select sum(p.amount) as paid from public.crm_bill_payments p where p.billing_document_id=d.id) bp on true
   where b.customer_id=c.id and b.service_status='completed' and b.completed_date is not null),'[]'::jsonb)
 ) order by c.created_at,c.id),'[]'::jsonb)
 into result from public.customers c
 where regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') in (phone10,'91'||phone10,'0'||phone10)
 and lower(regexp_replace(trim(coalesce(c.name,'')),'[[:space:]]+',' ','g'))=cname;
 return result;
end $function$;
revoke all on function crm_private.crm_customer_portal_snapshot(text,text) from public,anon,authenticated;
grant execute on function crm_private.crm_customer_portal_snapshot(text,text) to service_role;
