BEGIN;
-- The private intro bucket must remain inaccessible even if another storage
-- policy grants broad public access. Separate roles before removing RPC grants.
ALTER POLICY intro_read_limit ON storage.objects TO authenticated
 USING (CASE WHEN bucket_id <> 'vero-intros' THEN true
   WHEN name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   THEN public.vero_intro_visible(name::uuid) ELSE false END);
ALTER POLICY intro_insert_limit ON storage.objects TO authenticated;
ALTER POLICY intro_update_limit ON storage.objects TO authenticated;
ALTER POLICY intro_delete_limit ON storage.objects TO authenticated;
CREATE POLICY vero_intro_anon_deny ON storage.objects AS RESTRICTIVE FOR ALL TO anon
 USING (bucket_id <> 'vero-intros') WITH CHECK (bucket_id <> 'vero-intros');

REVOKE ALL ON FUNCTION public.vero_intro_visible(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.vero_intro_visible(uuid) TO authenticated;
-- Only the definer signalling RPC needs the internal peer lookup.
REVOKE ALL ON FUNCTION public.vero_video_peer(text) FROM PUBLIC,anon,authenticated;
COMMIT;
