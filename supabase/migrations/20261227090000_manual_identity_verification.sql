BEGIN;

-- This migration targets the schema bundled with vero-the-social.
DO $$
BEGIN
  IF to_regclass('public.connection_members') IS NULL OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
      AND table_name = 'verification_requests' AND column_name = 'selfie_url'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
      AND table_name = 'messages' AND column_name = 'connection_id'
  ) THEN
    RAISE EXCEPTION 'This migration requires the vero-the-social schema from the repository';
  END IF;
END;
$$;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS identity_verified_at timestamptz;
ALTER TABLE public.verification_requests
  ADD COLUMN IF NOT EXISTS profile_photo_path text,
  ADD COLUMN IF NOT EXISTS submitted_profile_type public.profile_type,
  ADD COLUMN IF NOT EXISTS submitted_name text;

-- No client Storage policies grant access to this bucket. All reads and writes go through the app.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('identity-evidence', 'identity-evidence', false, 1500000, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 1500000,
  allowed_mime_types = ARRAY['image/jpeg'];

CREATE POLICY "Identity evidence is server only" ON storage.objects AS RESTRICTIVE
  FOR ALL TO anon, authenticated
  USING (bucket_id <> 'identity-evidence') WITH CHECK (bucket_id <> 'identity-evidence');

DROP TRIGGER IF EXISTS on_admin_created ON public.admin_users;
DROP POLICY IF EXISTS "Users can insert own verification request" ON public.verification_requests;
DROP POLICY IF EXISTS "Admins can update verification requests" ON public.verification_requests;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- The original profile constraint requires a display name even before onboarding.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name) VALUES (NEW.id, 'Novo perfil')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_profile_verification()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  IF NEW.identity_verified_at IS DISTINCT FROM OLD.identity_verified_at
     OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
     OR NEW.avatar_locked IS DISTINCT FROM OLD.avatar_locked
     OR NEW.strikes IS DISTINCT FROM OLD.strikes
     OR (NEW.verification_status IS DISTINCT FROM OLD.verification_status AND NOT
       (COALESCE(NEW.verification_status = 'banned', false) AND public.is_admin()))
     OR ((OLD.avatar_locked IS TRUE OR OLD.identity_verified_at IS NOT NULL OR OLD.verification_status = 'pending')
       AND (NEW.avatar_url IS DISTINCT FROM OLD.avatar_url OR NEW.profile_type IS DISTINCT FROM OLD.profile_type))
  THEN RAISE EXCEPTION 'Verification fields are managed by the server' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profile_verification ON public.profiles;
CREATE TRIGGER protect_profile_verification AFTER UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_verification();

CREATE OR REPLACE FUNCTION public.is_verified(profile_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = profile_id
      AND p.verification_status = 'verified' AND p.identity_verified_at IS NOT NULL
      AND p.terms_accepted_at IS NOT NULL
  );
$$;

-- Support existing pending records without treating them as submissions in the new flow.
CREATE UNIQUE INDEX IF NOT EXISTS verification_one_new_pending_per_profile
  ON public.verification_requests (user_id)
  WHERE status = 'pending' AND profile_photo_path IS NOT NULL;

CREATE OR REPLACE FUNCTION public.submit_identity_verification(
  p_user uuid, p_request uuid, p_profile_type public.profile_type, p_name text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  profile public.profiles%ROWTYPE;
  folder text := p_user::text || '/' || p_request::text || '/';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user AND email_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Email confirmation required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO profile FROM public.profiles WHERE id = p_user FOR UPDATE;
  IF NOT FOUND OR profile.terms_accepted_at IS NULL OR profile.verification_status = 'banned'
     OR (profile.verification_status = 'verified' AND profile.identity_verified_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Profile is ineligible' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.verification_requests WHERE user_id = p_user AND status = 'pending') THEN
    RAISE EXCEPTION 'Pending verification already exists' USING ERRCODE = '23505';
  END IF;
  IF p_profile_type IS NULL OR p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 2 AND 60
     OR (SELECT count(*) FROM storage.objects WHERE bucket_id = 'identity-evidence'
         AND name IN (folder || 'selfie.jpg', folder || 'proof.jpg', folder || 'profile.jpg')) <> 3 THEN
    RAISE EXCEPTION 'Incomplete verification' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.verification_requests (
    id, user_id, selfie_url, proof_url, profile_photo_path, submitted_profile_type, submitted_name
  ) VALUES (
    p_request, p_user, folder || 'selfie.jpg', folder || 'proof.jpg', folder || 'profile.jpg',
    p_profile_type, btrim(p_name)
  );
  UPDATE public.profiles SET verification_status = 'pending' WHERE id = p_user;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_identity_verification(
  p_reviewer uuid, p_request uuid, p_approve boolean
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  review public.verification_requests%ROWTYPE;
  profile public.profiles%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = p_reviewer) THEN
    RAISE EXCEPTION 'Admin role required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO review FROM public.verification_requests WHERE id = p_request;
  IF NOT FOUND THEN RETURN false; END IF;
  -- Always lock profiles before requests, including during simultaneous submissions and reviews.
  SELECT * INTO profile FROM public.profiles WHERE id = review.user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO review FROM public.verification_requests WHERE id = p_request FOR UPDATE;
  IF NOT FOUND OR review.status IS DISTINCT FROM 'pending' OR p_approve IS NULL THEN RETURN false; END IF;

  IF p_approve THEN
    IF profile.verification_status IS DISTINCT FROM 'pending' OR profile.terms_accepted_at IS NULL
       OR review.profile_photo_path IS NULL OR review.submitted_profile_type IS NULL
       OR (SELECT count(*) FROM storage.objects WHERE bucket_id = 'identity-evidence'
         AND name IN (review.profile_photo_path, review.selfie_url, review.proof_url)) <> 3 THEN RETURN false; END IF;

    UPDATE public.profiles SET
      verification_status = 'verified', verified_at = now(), identity_verified_at = now(),
      avatar_locked = true, avatar_url = '/api/verification/avatar/' || review.id::text,
      profile_type = review.submitted_profile_type,
      display_name = CASE WHEN review.submitted_profile_type = 'single' THEN review.submitted_name ELSE NULL END,
      couple_name = CASE WHEN review.submitted_profile_type = 'couple' THEN review.submitted_name ELSE NULL END
    WHERE id = review.user_id;
  ELSIF profile.verification_status = 'pending' THEN
    UPDATE public.profiles SET verification_status = 'rejected' WHERE id = review.user_id;
  END IF;

  UPDATE public.verification_requests SET
    status = CASE WHEN p_approve THEN 'approved'::public.verification_request_status
      ELSE 'rejected'::public.verification_request_status END,
    reviewed_by = p_reviewer, reviewed_at = now()
  WHERE id = review.id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_identity_verification(uuid, uuid, public.profile_type, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.review_identity_verification(uuid, uuid, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_identity_verification(uuid, uuid, public.profile_type, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.review_identity_verification(uuid, uuid, boolean) TO service_role;

DROP POLICY IF EXISTS "Verified users can read other profiles" ON public.profiles;
CREATE POLICY "Verified users can read other profiles" ON public.profiles FOR SELECT TO authenticated
  USING (id <> auth.uid() AND public.is_verified(auth.uid()) AND public.is_verified(id));

CREATE OR REPLACE FUNCTION public.get_candidates(limit_count integer DEFAULT 10)
RETURNS SETOF public.profiles LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT candidate.* FROM public.profiles candidate
  JOIN public.profiles viewer ON viewer.id = auth.uid()
  WHERE candidate.id <> viewer.id
    AND public.is_verified(viewer.id) AND public.is_verified(candidate.id)
    AND ((candidate.profile_type = 'single' AND viewer.preferences->>'show_singles' IS DISTINCT FROM 'false')
      OR (candidate.profile_type = 'couple' AND viewer.preferences->>'show_couples' IS DISTINCT FROM 'false'))
    AND NOT EXISTS (SELECT FROM public.profile_interactions i WHERE i.actor_id = viewer.id AND i.target_id = candidate.id)
    AND NOT EXISTS (SELECT FROM public.reports r
      WHERE (r.reporter_id = viewer.id AND r.reported_profile_id = candidate.id)
        OR (r.reporter_id = candidate.id AND r.reported_profile_id = viewer.id))
  ORDER BY random() LIMIT least(greatest(coalesce(limit_count, 10), 0), 50);
$$;

-- The existing notification trigger resolves its types and tables in public.
ALTER FUNCTION public.handle_new_member_match() SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.handle_new_swipe(target_id uuid, interaction_type public.interaction_type)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  viewer uuid := auth.uid();
  viewer_type public.profile_type;
  target_type public.profile_type;
  match_id uuid;
BEGIN
  IF viewer IS NULL OR target_id IS NULL OR viewer = target_id OR interaction_type IS NULL THEN
    RETURN jsonb_build_object('is_match', false);
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(least(viewer, target_id)::text || greatest(viewer, target_id)::text, 0));
  IF NOT public.is_verified(viewer) OR NOT public.is_verified(target_id) OR EXISTS (
    SELECT FROM public.reports r WHERE (r.reporter_id = viewer AND r.reported_profile_id = target_id)
      OR (r.reporter_id = target_id AND r.reported_profile_id = viewer)
  ) THEN RETURN jsonb_build_object('is_match', false); END IF;

  INSERT INTO public.profile_interactions (actor_id, target_id, interaction_type)
  VALUES (viewer, target_id, interaction_type)
  ON CONFLICT ON CONSTRAINT profile_interactions_actor_id_target_id_key DO NOTHING;

  IF NOT EXISTS (SELECT FROM public.profile_interactions a JOIN public.profile_interactions b
      ON b.actor_id = a.target_id AND b.target_id = a.actor_id
      WHERE a.actor_id = viewer AND a.target_id = handle_new_swipe.target_id
        AND a.interaction_type IN ('like', 'superlike') AND b.interaction_type IN ('like', 'superlike')) THEN
    RETURN jsonb_build_object('is_match', false);
  END IF;

  -- A previous connection, including a blocked one, prevents opening another conversation.
  IF EXISTS (SELECT FROM public.connection_members a JOIN public.connection_members b USING (connection_id)
      WHERE a.profile_id = viewer AND b.profile_id = target_id) THEN
    RETURN jsonb_build_object('is_match', false);
  END IF;

  SELECT profile_type INTO viewer_type FROM public.profiles WHERE id = viewer;
  SELECT profile_type INTO target_type FROM public.profiles WHERE id = target_id;
  INSERT INTO public.connections (connection_type, status, initiated_by) VALUES (
    CASE WHEN viewer_type = 'couple' AND target_type = 'single' THEN 'two_to_one'::public.connection_type
      WHEN viewer_type = 'single' AND target_type = 'couple' THEN 'one_to_two'::public.connection_type
      WHEN viewer_type = 'couple' AND target_type = 'couple' THEN 'group'::public.connection_type
      ELSE 'one_to_one'::public.connection_type END,
    'matched', viewer
  ) RETURNING id INTO match_id;
  INSERT INTO public.connection_members (connection_id, profile_id, role) VALUES
    (match_id, viewer, viewer_type::text::public.member_role),
    (match_id, target_id, target_type::text::public.member_role);
  RETURN jsonb_build_object('is_match', true, 'connection_id', match_id);
END;
$$;

DROP POLICY IF EXISTS "Users can create connections" ON public.connections;
DROP POLICY IF EXISTS "Users can join connections" ON public.connection_members;
DROP POLICY IF EXISTS "Users can leave connections" ON public.connection_members;
DROP POLICY IF EXISTS "Users can create their own interactions" ON public.profile_interactions;

-- Avoid referring to connection_members recursively in its own RLS policy.
CREATE OR REPLACE FUNCTION public.can_use_matched_connection(p_connection uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.is_verified(auth.uid()) AND EXISTS (
    SELECT FROM public.connections c JOIN public.connection_members cm ON cm.connection_id = c.id
    WHERE c.id = p_connection AND c.status = 'matched' AND cm.profile_id = auth.uid()
  ) AND NOT EXISTS (
    SELECT FROM public.connection_members cm WHERE cm.connection_id = p_connection
      AND NOT public.is_verified(cm.profile_id)
  );
$$;

DROP POLICY IF EXISTS "Users can read connection members" ON public.connection_members;
CREATE POLICY "Users can read connection members" ON public.connection_members FOR SELECT TO authenticated
  USING (public.can_use_matched_connection(connection_id));
DROP POLICY IF EXISTS "Users can update own connections" ON public.connections;
CREATE POLICY "Users can update own connections" ON public.connections FOR UPDATE TO authenticated
  USING (public.can_use_matched_connection(id)) WITH CHECK (status = 'blocked');

CREATE OR REPLACE FUNCTION public.limit_connection_updates()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user = 'authenticated' AND
    (NEW.id IS DISTINCT FROM OLD.id OR NEW.connection_type IS DISTINCT FROM OLD.connection_type
      OR NEW.initiated_by IS DISTINCT FROM OLD.initiated_by OR NEW.created_at IS DISTINCT FROM OLD.created_at)
  THEN RAISE EXCEPTION 'Only the connection status can change' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER limit_connection_updates BEFORE UPDATE ON public.connections
  FOR EACH ROW EXECUTE FUNCTION public.limit_connection_updates();

DROP POLICY IF EXISTS "Users can read messages in their connections" ON public.messages;
CREATE POLICY "Users can read messages in their connections" ON public.messages FOR SELECT TO authenticated
  USING (public.can_use_matched_connection(connection_id));
DROP POLICY IF EXISTS "Users can send messages in their connections" ON public.messages;
CREATE POLICY "Users can send messages in their connections" ON public.messages FOR INSERT TO authenticated
  WITH CHECK (sender_id = auth.uid() AND public.can_use_matched_connection(connection_id));
DROP POLICY IF EXISTS "Users can update own messages" ON public.messages;
DROP POLICY IF EXISTS "Users can delete own messages" ON public.messages;

REVOKE EXECUTE ON FUNCTION public.get_candidates(integer), public.handle_new_swipe(uuid, public.interaction_type),
  public.is_verified(uuid), public.can_use_matched_connection(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_candidates(integer), public.handle_new_swipe(uuid, public.interaction_type),
  public.is_verified(uuid), public.can_use_matched_connection(uuid) TO authenticated, service_role;

COMMIT;
