BEGIN;
CREATE TABLE public.vero_verification_challenges (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  challenge_id uuid NOT NULL UNIQUE,
  code text NOT NULL CHECK (code ~ '^[0-9]{6}$'),
  expires_at timestamptz NOT NULL
);
ALTER TABLE public.vero_verification_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vero_verification_challenges FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.vero_verification_challenges TO service_role;
ALTER TABLE public.verification_requests
  ADD COLUMN liveness_path text,
  ADD COLUMN liveness_mime text CHECK (liveness_mime IN ('video/mp4','video/webm')),
  ADD CONSTRAINT vero_liveness_pair CHECK ((liveness_path IS NULL)=(liveness_mime IS NULL)),
  ADD CONSTRAINT vero_liveness_consistent CHECK (liveness_path IS NULL OR (
    challenge_code ~ '^[0-9]{6}$' AND liveness_path=user_id::text||'/'||id::text||'/liveness.'||CASE WHEN liveness_mime='video/mp4' THEN 'mp4' ELSE 'webm' END
  ));
CREATE FUNCTION public.vero_protect_liveness_fields() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF current_user IN ('anon','authenticated') THEN
   IF TG_OP='INSERT' THEN
     IF NEW.liveness_path IS NOT NULL OR NEW.liveness_mime IS NOT NULL THEN RAISE EXCEPTION 'Server-managed proof' USING ERRCODE='42501'; END IF;
   ELSIF NEW.liveness_path IS DISTINCT FROM OLD.liveness_path OR NEW.liveness_mime IS DISTINCT FROM OLD.liveness_mime
     OR (OLD.liveness_path IS NOT NULL AND NEW.challenge_code IS DISTINCT FROM OLD.challenge_code) THEN
     RAISE EXCEPTION 'Server-managed proof' USING ERRCODE='42501';
   END IF;
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.vero_protect_liveness_fields() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER vero_protect_liveness_fields BEFORE INSERT OR UPDATE ON public.verification_requests
 FOR EACH ROW EXECUTE FUNCTION public.vero_protect_liveness_fields();
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('identity-liveness','identity-liveness',false,1200000,ARRAY['video/mp4','video/webm']);
CREATE POLICY vero_liveness_private ON storage.objects AS RESTRICTIVE
 FOR ALL TO anon,authenticated USING (bucket_id<>'identity-liveness') WITH CHECK (bucket_id<>'identity-liveness');

CREATE FUNCTION public.vero_issue_verification_challenge(p_user uuid,p_challenge uuid,p_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE c public.vero_verification_challenges%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=p_user AND identity_verified_at IS NULL
    AND terms_accepted_at IS NOT NULL AND banned_at IS NULL)
    OR EXISTS (SELECT 1 FROM public.verification_requests WHERE user_id=p_user AND status='pending' AND profile_photo_path IS NOT NULL)
    THEN RAISE EXCEPTION 'Profile ineligible' USING ERRCODE='42501'; END IF;
  INSERT INTO public.vero_verification_challenges(user_id,challenge_id,code,expires_at)
    VALUES(p_user,p_challenge,p_code,now()+interval '10 minutes')
  ON CONFLICT(user_id) DO UPDATE SET challenge_id=excluded.challenge_id,code=excluded.code,expires_at=excluded.expires_at
    WHERE public.vero_verification_challenges.expires_at<=now();
  SELECT * INTO c FROM public.vero_verification_challenges WHERE user_id=p_user;
  RETURN jsonb_build_object('id',c.challenge_id,'code',c.code,'expires_at',c.expires_at);
END;
$$;

CREATE FUNCTION public.vero_submit_live_identity(p_user uuid,p_request uuid,p_profile_type public.profile_type,p_name text,
  p_challenge uuid,p_mime text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE c public.vero_verification_challenges%ROWTYPE;
DECLARE path text := p_user::text||'/'||p_request::text||'/liveness.'||CASE WHEN p_mime='video/mp4' THEN 'mp4' ELSE 'webm' END;
BEGIN
  SELECT * INTO c FROM public.vero_verification_challenges WHERE user_id=p_user FOR UPDATE;
  IF NOT FOUND OR c.challenge_id IS DISTINCT FROM p_challenge OR c.expires_at<=now()
    OR p_mime IS NULL OR p_mime NOT IN ('video/mp4','video/webm')
    OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='identity-liveness' AND name=path)
    THEN RAISE EXCEPTION 'Invalid or expired challenge' USING ERRCODE='22023'; END IF;
  PERFORM public.submit_identity_verification(p_user,p_request,p_profile_type,p_name);
  UPDATE public.verification_requests SET challenge_code=c.code,liveness_path=path,liveness_mime=p_mime WHERE id=p_request;
  DELETE FROM public.vero_verification_challenges WHERE user_id=p_user;
END;
$$;

-- Older clients cannot approve a pending request that lacks a recorded challenge.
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
       OR review.liveness_path IS NULL OR review.liveness_mime IS NULL
       OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='identity-liveness' AND name=review.liveness_path)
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

REVOKE ALL ON FUNCTION public.vero_issue_verification_challenge(uuid,uuid,text),
  public.vero_submit_live_identity(uuid,uuid,public.profile_type,text,uuid,text),
  public.review_identity_verification(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.vero_issue_verification_challenge(uuid,uuid,text),
  public.vero_submit_live_identity(uuid,uuid,public.profile_type,text,uuid,text),
  public.review_identity_verification(uuid,uuid,boolean) TO service_role;
COMMIT;
