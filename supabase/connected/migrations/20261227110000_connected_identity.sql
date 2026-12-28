BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT FROM information_schema.columns WHERE table_schema = 'public'
      AND table_name = 'verification_requests' AND column_name = 'challenge_code'
  ) OR NOT EXISTS (
    SELECT FROM information_schema.columns WHERE table_schema = 'public'
      AND table_name = 'messages' AND column_name = 'conversation_id' AND udt_name = 'int8'
  ) THEN
    RAISE EXCEPTION 'This migration requires the connected VERO schema';
  END IF;
END;
$$;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS identity_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS avatar_locked boolean NOT NULL DEFAULT false;
ALTER TABLE public.verification_requests
  ADD COLUMN IF NOT EXISTS selfie_url text,
  ADD COLUMN IF NOT EXISTS proof_url text,
  ADD COLUMN IF NOT EXISTS profile_photo_path text,
  ADD COLUMN IF NOT EXISTS submitted_profile_type public.profile_type,
  ADD COLUMN IF NOT EXISTS submitted_name text;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('identity-evidence', 'identity-evidence', false, 1500000, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 1500000,
  allowed_mime_types = ARRAY['image/jpeg'];

CREATE POLICY "VERO private identity evidence" ON storage.objects AS RESTRICTIVE
  FOR ALL TO anon, authenticated
  USING (bucket_id <> 'identity-evidence') WITH CHECK (bucket_id <> 'identity-evidence');

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND public._is_admin(auth.uid());
$$;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_verified(profile_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT FROM public.profiles p WHERE p.id = profile_id
      AND p.verification_status = 'approved' AND p.identity_verified_at IS NOT NULL
      AND p.terms_accepted_at IS NOT NULL AND p.banned_at IS NULL
      AND NOT public._is_banned(p.id)
  );
$$;
REVOKE ALL ON FUNCTION public.is_verified(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_verified(uuid) TO authenticated, service_role;

CREATE POLICY "VERO reviewers can read managed requests" ON public.verification_requests
  FOR SELECT TO authenticated USING (profile_photo_path IS NOT NULL AND public.is_admin());

CREATE UNIQUE INDEX vero_one_managed_pending_review ON public.verification_requests(user_id)
  WHERE status = 'pending' AND profile_photo_path IS NOT NULL;

CREATE OR REPLACE FUNCTION public.protect_connected_identity_fields()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF current_user IN ('authenticated', 'anon') AND (
      NEW.identity_verified_at IS NOT NULL OR NEW.verified_at IS NOT NULL
      OR NEW.verification_status <> 'pending' OR NEW.avatar_locked OR NEW.is_admin IS TRUE
      OR NEW.banned_at IS NOT NULL OR NEW.strikes <> 0
    ) THEN RAISE EXCEPTION 'Verification fields are managed by the server' USING ERRCODE = '42501'; END IF;
    RETURN NEW;
  END IF;

  IF current_user IN ('authenticated', 'anon') AND (
    NEW.identity_verified_at IS DISTINCT FROM OLD.identity_verified_at
    OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
    OR NEW.verification_status IS DISTINCT FROM OLD.verification_status
    OR NEW.avatar_locked IS DISTINCT FROM OLD.avatar_locked OR NEW.is_admin IS DISTINCT FROM OLD.is_admin
    OR NEW.banned_at IS DISTINCT FROM OLD.banned_at OR NEW.strikes IS DISTINCT FROM OLD.strikes
  ) THEN RAISE EXCEPTION 'Verification fields are managed by the server' USING ERRCODE = '42501'; END IF;

  IF auth.uid() = OLD.id AND OLD.identity_verified_at IS NOT NULL AND (
    NEW.verification_status IS DISTINCT FROM OLD.verification_status
    OR NEW.avatar_url IS DISTINCT FROM OLD.avatar_url OR NEW.avatar_path IS DISTINCT FROM OLD.avatar_path
    OR NEW.profile_type IS DISTINCT FROM OLD.profile_type OR NEW.baseline_photo_id IS DISTINCT FROM OLD.baseline_photo_id
  ) THEN RAISE EXCEPTION 'Verified profile photo and type are locked' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER protect_connected_identity_fields BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_connected_identity_fields();

CREATE OR REPLACE FUNCTION public.protect_connected_review()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF current_user IN ('authenticated', 'anon') AND (
      NEW.profile_photo_path IS NOT NULL OR NEW.selfie_url IS NOT NULL OR NEW.proof_url IS NOT NULL
      OR NEW.submitted_name IS NOT NULL OR NEW.submitted_profile_type IS NOT NULL
      OR NEW.status <> 'pending' OR NEW.reviewed_at IS NOT NULL OR NEW.reviewed_by IS NOT NULL
    ) THEN RAISE EXCEPTION 'Managed evidence requires the verification endpoint' USING ERRCODE = '42501'; END IF;
  ELSIF OLD.profile_photo_path IS NOT NULL AND auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'Managed reviews require the review endpoint' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER protect_connected_review BEFORE INSERT OR UPDATE ON public.verification_requests
  FOR EACH ROW EXECUTE FUNCTION public.protect_connected_review();

CREATE OR REPLACE FUNCTION public.submit_identity_verification(
  p_user uuid, p_request uuid, p_profile_type public.profile_type, p_name text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  profile public.profiles%ROWTYPE;
  folder text := p_user::text || '/' || p_request::text || '/';
BEGIN
  IF NOT EXISTS (SELECT FROM auth.users WHERE id = p_user AND email_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Email confirmation required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO profile FROM public.profiles WHERE id = p_user FOR UPDATE;
  IF NOT FOUND OR profile.terms_accepted_at IS NULL OR profile.identity_verified_at IS NOT NULL
     OR profile.banned_at IS NOT NULL OR public._is_banned(p_user) THEN
    RAISE EXCEPTION 'Profile is ineligible' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT FROM public.verification_requests WHERE user_id = p_user
      AND status = 'pending' AND profile_photo_path IS NOT NULL) THEN
    RAISE EXCEPTION 'Pending verification already exists' USING ERRCODE = '23505';
  END IF;
  IF p_profile_type IS NULL OR p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 2 AND 60
     OR (SELECT count(*) FROM storage.objects WHERE bucket_id = 'identity-evidence'
         AND name IN (folder || 'selfie.jpg', folder || 'proof.jpg', folder || 'profile.jpg')) <> 3 THEN
    RAISE EXCEPTION 'Incomplete verification' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.verification_requests (
    id, user_id, type, challenge_code, selfie_url, proof_url,
    profile_photo_path, submitted_profile_type, submitted_name
  ) VALUES (
    p_request, p_user, CASE WHEN profile.verification_status = 'approved' THEN 'profile_change' ELSE 'initial' END,
    upper(left(p_request::text, 6)), folder || 'selfie.jpg', folder || 'proof.jpg',
    folder || 'profile.jpg', p_profile_type, btrim(p_name)
  );
  -- An applicant with an older approval keeps the existing account state during review.
  UPDATE public.profiles SET verification_status = 'pending'
    WHERE id = p_user AND verification_status = 'rejected';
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
  IF NOT public._is_admin(p_reviewer) THEN
    RAISE EXCEPTION 'Admin role required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO review FROM public.verification_requests WHERE id = p_request;
  IF NOT FOUND OR review.profile_photo_path IS NULL THEN RETURN false; END IF;
  SELECT * INTO profile FROM public.profiles WHERE id = review.user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO review FROM public.verification_requests WHERE id = p_request FOR UPDATE;
  IF NOT FOUND OR review.status <> 'pending' OR p_approve IS NULL THEN RETURN false; END IF;

  IF p_approve THEN
    IF profile.identity_verified_at IS NOT NULL OR profile.terms_accepted_at IS NULL
       OR profile.banned_at IS NOT NULL OR public._is_banned(profile.id)
       OR review.submitted_profile_type IS NULL OR review.submitted_name IS NULL
       OR (SELECT count(*) FROM storage.objects WHERE bucket_id = 'identity-evidence'
         AND name IN (review.profile_photo_path, review.selfie_url, review.proof_url)) <> 3 THEN RETURN false; END IF;
    UPDATE public.profiles SET verification_status = 'approved', verified_at = now(),
      identity_verified_at = now(), avatar_locked = true, avatar_url = '/api/verification/avatar/' || review.id::text,
      display_name = review.submitted_name, profile_type = review.submitted_profile_type
    WHERE id = review.user_id;
  ELSIF profile.verification_status = 'pending' THEN
    UPDATE public.profiles SET verification_status = 'rejected' WHERE id = review.user_id;
  END IF;

  UPDATE public.verification_requests SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
    reviewed_by = p_reviewer, reviewed_at = now() WHERE id = review.id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.submit_identity_verification(uuid, uuid, public.profile_type, text),
  public.review_identity_verification(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_identity_verification(uuid, uuid, public.profile_type, text),
  public.review_identity_verification(uuid, uuid, boolean) TO service_role;

COMMIT;
