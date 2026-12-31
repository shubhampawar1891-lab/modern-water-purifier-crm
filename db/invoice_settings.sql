-- Add owner-editable invoice defaults, copied immutably into new issued bills.
-- No existing documents or other business fields are changed.
alter table public.crm_business_settings
 add column if not exists invoice_address text not null default '' check (length(invoice_address)<=1000),
 add column if not exists invoice_terms text not null default '' check (length(invoice_terms)<=3000);
grant update (invoice_address, invoice_terms) on public.crm_business_settings to authenticated;
-- Existing owner-only UPDATE/SELECT row policies continue to apply.
CREATE OR REPLACE FUNCTION crm_private.crm_save_billing_document(p_request_id uuid, p_doc_type text, p_customer_id uuid, p_customer jsonb, p_items jsonb, p_notes text, p_source_quotation_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_doc public.crm_billing_documents%rowtype;
 v_quote public.crm_billing_documents%rowtype;
 v_name text; v_phone text; v_address text; v_business jsonb;
 v_items jsonb := '[]'::jsonb; v_line jsonb; v_desc text; v_unit text;
 v_qty numeric; v_rate numeric; v_disc numeric; v_gross numeric;
 v_stock_product uuid; v_stock_loc text; v_stock_name text; v_stock_unit text; v_line_no int:=0; v_affected int;
 v_sub numeric:=0; v_discount numeric:=0;
 v_date date:=timezone('Asia/Kolkata',now())::date;
 v_year int; v_serial int; v_number text; v_user uuid:=auth.uid();
begin
 if v_user is null or not exists(select 1 from public.crm_user_roles r where r.user_id=v_user and r.role='owner') then
  raise exception 'Owner access required' using errcode='42501';
 end if;
 if p_request_id is null or p_doc_type is null or p_doc_type not in ('bill','quote') then raise exception 'Invalid document type or request'; end if;
 lock table public.crm_billing_documents in share row exclusive mode;
 select * into v_doc from public.crm_billing_documents where request_id=p_request_id;
 if found then return to_jsonb(v_doc); end if;
 if p_source_quotation_id is not null then
  if p_doc_type<>'bill' then raise exception 'Only bills can be created from a quotation'; end if;
  select * into v_quote from public.crm_billing_documents where id=p_source_quotation_id and doc_type='quote';
  if not found then raise exception 'Quotation not found'; end if;
  select * into v_doc from public.crm_billing_documents where source_quotation_id=p_source_quotation_id;
  if found then return to_jsonb(v_doc); end if;
  p_customer_id:=v_quote.customer_id; v_name:=v_quote.customer_name; v_phone:=v_quote.customer_phone; v_address:=v_quote.customer_address;
  p_items:=v_quote.items; p_notes:=v_quote.notes;
 elsif p_customer_id is not null then
  select name,coalesce(phone,''),concat_ws(', ',nullif(address,''),nullif(area,'')) into v_name,v_phone,v_address from public.customers where id=p_customer_id;
  if not found then raise exception 'Customer not found'; end if;
 else
  v_name:=trim(coalesce(p_customer->>'name','')); v_phone:=trim(coalesce(p_customer->>'phone','')); v_address:=trim(coalesce(p_customer->>'address',''));
 end if;
 if coalesce(trim(v_name),'')='' or length(v_name)>250 or length(v_phone)>60 or length(v_address)>1500 or length(coalesce(p_notes,''))>3000 then raise exception 'Invalid customer details or notes'; end if;
 select jsonb_build_object('name',business_name,'phone',business_phone,'address',case when p_doc_type='bill' then coalesce(nullif(trim(invoice_address),''),business_address) else business_address end,'email',business_email,'whatsapp',whatsapp_phone) || case when p_doc_type='bill' then jsonb_build_object('invoice_terms',invoice_terms) else '{}'::jsonb end into v_business from public.crm_business_settings where id=1;
 if coalesce(trim(v_business->>'name'),'')='' or coalesce(trim(v_business->>'address'),'')='' then raise exception 'Set business name and address in Settings first'; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' then raise exception 'Add at least one item'; end if;
 if jsonb_array_length(p_items) not between 1 and 50 then raise exception 'Enter 1–50 items'; end if;
 for v_line in select value from jsonb_array_elements(p_items) loop
  v_desc:=trim(coalesce(v_line->>'description','')); v_unit:=trim(coalesce(nullif(v_line->>'unit',''),'Nos'));
  v_qty:=(v_line->>'quantity')::numeric; v_rate:=(v_line->>'rate')::numeric; v_disc:=coalesce((v_line->>'discount')::numeric,0);
  if v_desc='' or length(v_desc)>500 or v_unit='' or length(v_unit)>40 or v_qty is null or v_qty<=0 or v_qty>100000 or v_qty<>round(v_qty,3) or v_rate is null or v_rate<0 or v_rate>10000000 or v_rate<>round(v_rate,2) or v_disc<0 or v_disc<>round(v_disc,2) then raise exception 'Invalid item, quantity, rate or discount'; end if;
  v_stock_product:=nullif(v_line->>'stock_product_id','')::uuid;
  v_stock_loc:=nullif(v_line->>'stock_location_id','');
  if (v_stock_product is null) <> (v_stock_loc is null) then raise exception 'Select both stock material and location'; end if;
  if v_stock_product is not null then
    select name,unit into v_stock_name,v_stock_unit from public.crm_stock_products where id=v_stock_product;
    if not found then raise exception 'Stock material not found'; end if;
    if not exists(select 1 from public.crm_stock_locations where id=v_stock_loc) then raise exception 'Stock location not found'; end if;
    if p_source_quotation_id is null then v_desc:=v_stock_name; v_unit:=v_stock_unit; end if;
  end if;
  v_gross:=round(v_qty*v_rate,2);
  if v_disc>v_gross then raise exception 'Discount cannot exceed item amount'; end if;
  v_sub:=v_sub+v_gross; v_discount:=v_discount+v_disc;
  v_items:=v_items||jsonb_build_array(jsonb_build_object('description',v_desc,'unit',v_unit,'quantity',v_qty,'rate',v_rate,'discount',v_disc,'gross',v_gross,'amount',v_gross-v_disc,'stock_product_id',v_stock_product,'stock_location_id',v_stock_loc));
 end loop;
 if v_sub>=1000000000000 then raise exception 'Document amount too large'; end if;
 v_year:=extract(year from v_date)::int - case when extract(month from v_date)<4 then 1 else 0 end;
 select coalesce(max(serial),0)+1 into v_serial from public.crm_billing_documents where doc_type=p_doc_type and fiscal_year=v_year;
 if v_serial>99999 then raise exception 'Document numbering limit reached'; end if;
 v_number:=(case p_doc_type when 'quote' then 'Q-' else 'B-' end)||lpad((v_year%100)::text,2,'0')||lpad(((v_year+1)%100)::text,2,'0')||'-'||lpad(v_serial::text,5,'0');
 insert into public.crm_billing_documents(request_id,doc_type,doc_number,fiscal_year,serial,document_date,customer_id,customer_name,customer_phone,customer_address,business,items,subtotal,discount,total,notes,source_quotation_id,created_by)
 values(p_request_id,p_doc_type,v_number,v_year,v_serial,v_date,p_customer_id,v_name,v_phone,v_address,v_business,v_items,v_sub,v_discount,v_sub-v_discount,coalesce(p_notes,''),p_source_quotation_id,v_user) returning * into v_doc;
 if p_doc_type='bill' and exists(select 1 from jsonb_array_elements(v_items) e where e->>'stock_product_id' is not null) then
   lock table public.crm_stock_balances in share row exclusive mode;
   for v_line in select value from jsonb_array_elements(v_items) loop
     v_line_no:=v_line_no+1;
     v_stock_product:=(v_line->>'stock_product_id')::uuid; v_stock_loc:=v_line->>'stock_location_id';
     if v_stock_product is not null then
       v_qty:=(v_line->>'quantity')::numeric;
       update public.crm_stock_balances set quantity=quantity-v_qty where product_id=v_stock_product and location_id=v_stock_loc and quantity>=v_qty;
       get diagnostics v_affected=row_count;
       if v_affected<>1 then raise exception 'Insufficient stock: % at % / अपुरा स्टॉक',v_line->>'description',v_stock_loc; end if;
       insert into public.crm_stock_movements(request_id,kind,product_id,from_location,quantity,reference,notes,created_by,billing_document_id,billing_line_no)
       values(gen_random_uuid(),'used',v_stock_product,v_stock_loc,v_qty,v_number,'Automatic bill deduction',v_user,v_doc.id,v_line_no);
     end if;
   end loop;
 end if;
 return to_jsonb(v_doc);
end;
$function$
;
