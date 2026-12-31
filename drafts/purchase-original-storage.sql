-- DRAFT: apply only in an approved isolated test project first.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('crm-purchase-bills','crm-purchase-bills',false,15728640,array['application/pdf','image/jpeg','image/png']);
create policy mwp_purchase_original_owner_select on storage.objects
for select to authenticated
using (bucket_id='crm-purchase-bills'
 and exists(select 1 from public.crm_user_roles r where r.user_id=(select auth.uid()) and r.role='owner')
 and exists(select 1 from public.crm_trade_documents d where d.kind='purchase' and d.id::text=split_part(objects.name,'/',1)));
create policy mwp_purchase_original_owner_insert on storage.objects
for insert to authenticated
with check (bucket_id='crm-purchase-bills'
 and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{64}[.](pdf|jpg|png)$'
 and exists(select 1 from public.crm_user_roles r where r.user_id=(select auth.uid()) and r.role='owner')
 and exists(select 1 from public.crm_trade_documents d where d.kind='purchase' and d.id::text=split_part(objects.name,'/',1)));
-- Deliberately no update/delete policies. Never overwrite original files.
commit;
