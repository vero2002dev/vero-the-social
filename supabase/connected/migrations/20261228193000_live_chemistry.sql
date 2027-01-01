BEGIN;
ALTER TABLE public.vero_live_presence ADD COLUMN chemistry_choice boolean, ADD COLUMN chemistry_match text;
ALTER TABLE public.vero_video_calls ADD COLUMN answered_at timestamptz;
CREATE FUNCTION public.vero_video_answer_time() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF OLD.answer IS NULL AND NEW.answer IS NOT NULL THEN NEW.answered_at:=now(); END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER vero_video_answer_time BEFORE UPDATE OF answer ON public.vero_video_calls
FOR EACH ROW EXECUTE FUNCTION public.vero_video_answer_time();
REVOKE ALL ON FUNCTION public.vero_video_answer_time() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.vero_live_pair_allowed(a uuid,b uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT a<>b AND public.is_verified(a) AND public.is_verified(b)
    AND NOT public._is_blocked(a,b)
    AND NOT EXISTS (SELECT FROM public.matches m WHERE m.user1=least(a,b) AND m.user2=greatest(a,b)
      AND (m.status='blocked' OR (m.status='active' AND NOT EXISTS (
        SELECT FROM public.vero_live_presence q JOIN public.conversations c ON c.match_id=m.id
        WHERE q.user_id=a AND q.peer=b AND q.room IS NOT NULL AND q.chemistry_match=c.id::text))))
    AND NOT EXISTS (SELECT FROM public.reports r WHERE (r.reporter,r.reported) IN ((a,b),(b,a)))
    AND NOT EXISTS (SELECT FROM public.vero_live_exclusions x
      WHERE x.user_a=least(a,b) AND x.user_b=greatest(a,b) AND x.until_at>now());
$$;



CREATE FUNCTION public.vero_live_chemistry(p_viewer uuid,p_room text,p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  me public.vero_live_presence%ROWTYPE;
  other public.vero_live_presence%ROWTYPE;
  v_match_id bigint;
  conversation text;
BEGIN
  IF p_viewer IS NULL OR NOT public.is_verified(p_viewer)
    OR p_action IS NULL OR p_action NOT IN ('poll','like','decline')
    OR p_room IS NULL OR left(p_room,5)<>'live:' THEN RAISE insufficient_privilege; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('vero:live:queue',0));
  SELECT * INTO me FROM public.vero_live_presence q WHERE q.user_id=p_viewer
    AND ('live:'||q.room::text)=p_room AND q.lease_until>now() AND q.accepted;
  IF me.user_id IS NULL THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO other FROM public.vero_live_presence q WHERE q.user_id=me.peer
    AND q.peer=p_viewer AND q.room=me.room AND q.lease_until>now() AND q.accepted;
  IF other.user_id IS NULL OR NOT public.vero_live_pair_allowed(p_viewer,me.peer) THEN RAISE insufficient_privilege; END IF;
  IF me.chemistry_match IS NOT NULL THEN RETURN jsonb_build_object('state','match','room',me.chemistry_match); END IF;
  IF NOT EXISTS (SELECT FROM public.vero_video_calls c WHERE c.room=p_room AND c.answer IS NOT NULL
    AND c.answered_at<=now()-interval '30 seconds' AND least(c.caller_until,c.recipient_until)>now()) THEN
    RETURN jsonb_build_object('state','unavailable');
  END IF;
  IF p_action IN ('like','decline') AND me.chemistry_choice IS NULL THEN
    UPDATE public.vero_live_presence SET chemistry_choice=(p_action='like') WHERE user_id=p_viewer RETURNING * INTO me;
  END IF;
  IF me.chemistry_choice IS TRUE AND other.chemistry_choice IS TRUE THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('vero:'||least(p_viewer,me.peer)::text||greatest(p_viewer,me.peer)::text,0));
    IF NOT public.vero_live_pair_allowed(p_viewer,me.peer) THEN RAISE insufficient_privilege; END IF;
    INSERT INTO public.matches (user1,user2,status,expires_at,vero_requested_by)
      VALUES (least(p_viewer,me.peer),greatest(p_viewer,me.peer),'active',now()+interval '48 hours',p_viewer)
      ON CONFLICT(user1,user2) DO UPDATE SET status='active',vero_requested_by=p_viewer
        WHERE matches.status IN ('pending','expired')
      RETURNING id INTO v_match_id;
    IF v_match_id IS NULL THEN RAISE EXCEPTION 'Match unavailable'; END IF;
    INSERT INTO public.conversations(match_id) VALUES(v_match_id) ON CONFLICT(match_id) DO NOTHING;
    SELECT c.id::text INTO conversation FROM public.conversations c WHERE c.match_id=v_match_id;
    UPDATE public.vero_live_presence SET chemistry_match=conversation WHERE room=me.room;
    RETURN jsonb_build_object('state','match','room',conversation);
  END IF;
  RETURN jsonb_build_object('state',CASE WHEN me.chemistry_choice IS TRUE THEN 'waiting'
    WHEN me.chemistry_choice IS FALSE THEN 'declined' ELSE 'available' END);
END;
$$;
REVOKE ALL ON FUNCTION public.vero_live_chemistry(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.vero_live_chemistry(uuid,text,text) TO service_role;
COMMIT;
