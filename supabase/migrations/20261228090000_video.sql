BEGIN;

CREATE FUNCTION public.vero_video_peer(p_room text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT member.profile_id FROM public.connection_members member
  WHERE member.connection_id::text = p_room AND member.profile_id <> auth.uid()
    AND public.can_use_matched_connection(member.connection_id)
    AND NOT EXISTS (SELECT FROM public.reports r WHERE
      (r.reporter_id, r.reported_profile_id) IN ((auth.uid(), member.profile_id), (member.profile_id, auth.uid())));
$$;

CREATE FUNCTION public.vero_intro_visible(p_owner uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.is_verified(auth.uid()) AND (auth.uid() = p_owner OR (public.is_verified(p_owner) AND NOT EXISTS (SELECT FROM public.reports r WHERE
      (r.reporter_id, r.reported_profile_id) IN ((auth.uid(), p_owner), (p_owner, auth.uid())))
    AND NOT EXISTS (SELECT FROM public.connection_members a JOIN public.connection_members b USING(connection_id)
      JOIN public.connections c ON c.id=a.connection_id WHERE c.status='blocked' AND a.profile_id=auth.uid() AND b.profile_id=p_owner)));
$$;

INSERT INTO storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
VALUES ('vero-intros','vero-intros',false,26214400,ARRAY['video/mp4','video/webm','video/quicktime']);

-- Each verified account owns one replaceable object, named with its profile UUID.
CREATE POLICY intro_owner ON storage.objects FOR ALL TO authenticated
  USING (bucket_id='vero-intros' AND name=auth.uid()::text AND public.is_verified(auth.uid()))
  WITH CHECK (bucket_id='vero-intros' AND name=auth.uid()::text AND public.is_verified(auth.uid()));
CREATE POLICY intro_view ON storage.objects FOR SELECT TO authenticated USING (bucket_id='vero-intros');
CREATE POLICY intro_read_limit ON storage.objects AS RESTRICTIVE FOR SELECT TO public USING (
  CASE WHEN bucket_id='vero-intros' THEN public.vero_intro_visible(name::uuid) ELSE true END);
CREATE POLICY intro_insert_limit ON storage.objects AS RESTRICTIVE FOR INSERT TO public WITH CHECK (
  bucket_id<>'vero-intros' OR (name=auth.uid()::text AND public.is_verified(auth.uid())));
CREATE POLICY intro_update_limit ON storage.objects AS RESTRICTIVE FOR UPDATE TO public USING (
  bucket_id<>'vero-intros' OR (name=auth.uid()::text AND public.is_verified(auth.uid())))
  WITH CHECK (bucket_id<>'vero-intros' OR (name=auth.uid()::text AND public.is_verified(auth.uid())));
CREATE POLICY intro_delete_limit ON storage.objects AS RESTRICTIVE FOR DELETE TO public USING (
  bucket_id<>'vero-intros' OR (name=auth.uid()::text AND public.is_verified(auth.uid())));

CREATE FUNCTION public.vero_has_intro(p_owner uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.vero_intro_visible(p_owner) AND EXISTS (
    SELECT FROM storage.objects WHERE bucket_id='vero-intros' AND name=p_owner::text);
$$;

CREATE TABLE public.vero_video_calls (
  room text PRIMARY KEY, token uuid NOT NULL, caller uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  recipient uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  offer text NOT NULL, answer text, caller_until timestamptz NOT NULL, recipient_until timestamptz NOT NULL
);
ALTER TABLE public.vero_video_calls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vero_video_calls FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.vero_video_signal(p_room text, p_action text, p_token uuid DEFAULT NULL, p_sdp text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  viewer uuid := auth.uid();
  peer uuid := public.vero_video_peer(p_room);
  call public.vero_video_calls%ROWTYPE;
BEGIN
  IF peer IS NULL OR viewer IS NULL THEN RAISE insufficient_privilege; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('video:' || p_room,0));
  DELETE FROM public.vero_video_calls WHERE room=p_room AND least(caller_until,recipient_until) <= now();
  SELECT * INTO call FROM public.vero_video_calls WHERE room=p_room;
  IF p_action='offer' THEN
    IF call.token IS NOT NULL OR p_token IS NULL OR coalesce(octet_length(p_sdp),0) NOT BETWEEN 1 AND 65536
      THEN RAISE EXCEPTION 'Call unavailable'; END IF;
    INSERT INTO public.vero_video_calls VALUES (p_room,p_token,viewer,peer,p_sdp,NULL,
      now()+interval '45 seconds',now()+interval '60 seconds') RETURNING * INTO call;
  ELSIF p_action='poll' THEN
    IF call.token IS NULL THEN RETURN NULL; END IF;
    IF p_token=call.token THEN
      UPDATE public.vero_video_calls SET
        caller_until=CASE WHEN viewer=caller THEN now()+interval '45 seconds' ELSE caller_until END,
        recipient_until=CASE WHEN viewer=recipient AND answer IS NOT NULL THEN now()+interval '45 seconds' ELSE recipient_until END
      WHERE room=p_room;
    END IF;
  ELSIF p_action='end' THEN
    DELETE FROM public.vero_video_calls WHERE room=p_room AND token=p_token;
    RETURN NULL;
  ELSIF p_action='answer' AND call.token=p_token AND viewer=call.recipient AND call.answer IS NULL
    AND coalesce(octet_length(p_sdp),0) BETWEEN 1 AND 65536 THEN
    UPDATE public.vero_video_calls SET answer=p_sdp,recipient_until=now()+interval '45 seconds'
      WHERE room=p_room RETURNING * INTO call;
  ELSE RAISE EXCEPTION 'Call unavailable';
  END IF;
  RETURN jsonb_build_object('token',call.token,'outgoing',viewer=call.caller,'offer',call.offer,'answer',call.answer);
END;
$$;

REVOKE ALL ON FUNCTION public.vero_video_peer(text), public.vero_intro_visible(uuid),
  public.vero_has_intro(uuid), public.vero_video_signal(text,text,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.vero_intro_visible(uuid) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.vero_has_intro(uuid), public.vero_video_signal(text,text,uuid,text) TO authenticated;
COMMIT;
