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

-- These lookups are only used by definer functions, not directly by the app.
REVOKE ALL ON FUNCTION public._is_admin(uuid),public._is_banned(uuid),public._is_blocked(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._is_admin(uuid),public._is_banned(uuid),public._is_blocked(uuid,uuid) TO service_role;
-- Existing chat RLS policies require this helper; restrict its viewer argument
-- to the authenticated caller so arbitrary identities cannot be tested.
CREATE OR REPLACE FUNCTION public._can_access_conversation(r bigint, viewer uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL AND viewer=auth.uid() AND EXISTS (
   SELECT FROM public.conversations c JOIN public.matches m ON m.id=c.match_id
   WHERE c.id=r AND viewer IN (m.user1,m.user2) AND m.status='active'
     AND NOT public._is_blocked(m.user1,m.user2) AND NOT public._is_banned(m.user1) AND NOT public._is_banned(m.user2)
 );
$$;
REVOKE ALL ON FUNCTION public._can_access_conversation(bigint,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public._can_access_conversation(bigint,uuid) TO authenticated;
COMMIT;
