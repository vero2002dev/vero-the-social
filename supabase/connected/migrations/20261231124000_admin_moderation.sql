BEGIN;
-- Existing reports have no creation timestamp; do not manufacture one.
ALTER TABLE public.reports
  ADD COLUMN moderation_decision text CHECK (moderation_decision IN ('dismiss','suspend')),
  ADD COLUMN moderation_note text CHECK (char_length(btrim(moderation_note)) BETWEEN 1 AND 500),
  ADD COLUMN moderation_reviewed_at timestamptz,
  ADD COLUMN moderation_reviewed_by uuid,
  ADD CONSTRAINT vero_report_review_complete CHECK (
    (moderation_decision IS NULL AND moderation_note IS NULL AND moderation_reviewed_at IS NULL AND moderation_reviewed_by IS NULL)
    OR (moderation_decision IS NOT NULL AND moderation_note IS NOT NULL AND moderation_reviewed_at IS NOT NULL AND moderation_reviewed_by IS NOT NULL)
  );
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
-- The existing reporting RPCs write as server; preserve private report boundaries.
REVOKE ALL ON public.reports FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reports TO service_role;
CREATE INDEX vero_reports_pending_idx ON public.reports(id DESC) WHERE moderation_decision IS NULL;
CREATE INDEX vero_reports_reviewed_idx ON public.reports(id DESC) WHERE moderation_decision IS NOT NULL;

CREATE FUNCTION public.vero_admin_overview(p_actor uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id=p_actor) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501';
  END IF;
  RETURN jsonb_build_object(
    'profiles',(SELECT count(*) FROM public.profiles),
    'verified',(SELECT count(*) FROM public.profiles WHERE verification_status='approved' AND identity_verified_at IS NOT NULL AND terms_accepted_at IS NOT NULL AND banned_at IS NULL),
    'suspended',(SELECT count(*) FROM public.profiles WHERE banned_at IS NOT NULL),
    'verification_pending',(SELECT count(*) FROM public.verification_requests WHERE status='pending' AND profile_photo_path IS NOT NULL),
    'reports_pending',(SELECT count(*) FROM public.reports WHERE moderation_decision IS NULL),
    'reports_reviewed',(SELECT count(*) FROM public.reports WHERE moderation_decision IS NOT NULL),
    'matches_active',(SELECT count(*) FROM public.matches WHERE status='active'),
    'premium_active',(SELECT count(*) FROM public.vero_premium_entitlements WHERE active_until>now())
  );
END;
$$;

CREATE FUNCTION public.vero_admin_report_list(p_actor uuid,p_reviewed boolean,p_before bigint DEFAULT NULL)
RETURNS TABLE(id text, reporter_name text, reported_name text, reported_id uuid, reason text, details text,
  decision text, note text, reviewed_at timestamptz, suspended boolean, protected_admin boolean)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id=p_actor) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT r.id::text, coalesce(a.display_name,a.nickname,'Perfil indisponível'),
    coalesce(b.display_name,b.nickname,'Perfil indisponível'), r.reported, left(r.reason,1000), left(r.details,2000),
    r.moderation_decision,r.moderation_note,r.moderation_reviewed_at,
    b.banned_at IS NOT NULL, EXISTS(SELECT 1 FROM public.admin_users au WHERE au.user_id=r.reported)
  FROM public.reports r
  LEFT JOIN public.profiles a ON a.id=r.reporter
  LEFT JOIN public.profiles b ON b.id=r.reported
  WHERE (r.moderation_decision IS NOT NULL)=p_reviewed AND (p_before IS NULL OR r.id<p_before)
  ORDER BY r.id DESC LIMIT 31;
END;
$$;

CREATE FUNCTION public.vero_admin_review_report(p_actor uuid,p_report bigint,p_decision text,p_note text)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE item public.reports%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id=p_actor) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('dismiss','suspend') OR p_note IS NULL
    OR char_length(btrim(p_note)) NOT BETWEEN 1 AND 500 THEN RETURN 'invalid'; END IF;
  SELECT * INTO item FROM public.reports WHERE id=p_report FOR UPDATE;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  IF item.moderation_decision IS NOT NULL THEN RETURN 'reviewed'; END IF;
  IF p_decision='suspend' THEN
    -- No moderation decision can remove a founder/admin's access.
    IF item.reported=p_actor OR EXISTS(SELECT 1 FROM public.admin_users WHERE user_id=item.reported) THEN RETURN 'protected'; END IF;
    UPDATE public.profiles SET banned_at=coalesce(banned_at,now()) WHERE id=item.reported;
    IF NOT FOUND THEN RETURN 'missing'; END IF;
  END IF;
  UPDATE public.reports SET moderation_decision=p_decision, moderation_note=btrim(p_note),
    moderation_reviewed_at=now(),moderation_reviewed_by=p_actor WHERE id=p_report;
  RETURN 'saved';
END;
$$;
REVOKE ALL ON FUNCTION public.vero_admin_overview(uuid), public.vero_admin_report_list(uuid,boolean,bigint),
  public.vero_admin_review_report(uuid,bigint,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.vero_admin_overview(uuid), public.vero_admin_report_list(uuid,boolean,bigint),
  public.vero_admin_review_report(uuid,bigint,text,text) TO service_role;
COMMIT;
