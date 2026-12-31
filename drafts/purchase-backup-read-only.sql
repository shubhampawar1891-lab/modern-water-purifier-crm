CREATE TABLE IF NOT EXISTS public.crm_purchase_backup_readers (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE
);
ALTER TABLE public.crm_purchase_backup_readers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_purchase_backup_readers FROM anon, authenticated;
GRANT SELECT ON public.crm_purchase_backup_readers TO authenticated;
CREATE POLICY mwp_purchase_backup_reader_self ON public.crm_purchase_backup_readers FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY mwp_purchase_backup_read_only ON storage.objects FOR SELECT TO authenticated USING (
 bucket_id='crm-purchase-bills'
 AND name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{64}[.](pdf|jpg|png)$'
 AND EXISTS(SELECT 1 FROM public.crm_purchase_backup_readers r WHERE r.user_id=(SELECT auth.uid()))
);