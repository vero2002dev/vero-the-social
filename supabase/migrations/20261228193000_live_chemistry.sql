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
    AND NOT EXISTS (SELECT FROM public.reports r WHERE (r.reporter_id,r.reported_profile_id) IN ((a,b),(b,a)))
    AND NOT EXISTS (
      SELECT FROM public.connection_members x JOIN public.connection_members y USING(connection_id)
      JOIN public.connections c ON c.id=x.connection_id WHERE x.profile_id=a AND y.profile_id=b
        AND (c.status<>'matched' OR NOT EXISTS (
          SELECT FROM public.vero_live_presence q WHERE q.user_id=a AND q.peer=b AND q.room IS NOT NULL
            AND q.chemistry_match=c.id::text)))
    AND NOT EXISTS (SELECT FROM public.vero_live_exclusions x
      WHERE x.user_a=least(a,b) AND x.user_b=greatest(a,b) AND x.until_at>now());
$$;


CREATE OR REPLACE FUNCTION public.vero_live_queue(p_ticket uuid,p_action text,p_reason text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  viewer uuid:=auth.uid();
  me public.vero_live_presence%ROWTYPE;
  other public.vero_live_presence%ROWTYPE;
  peer uuid;
  new_room uuid;
  peer_name text;
BEGIN
  IF viewer IS NULL OR p_ticket IS NULL OR NOT public.is_verified(viewer) THEN RAISE insufficient_privilege; END IF;
  IF p_action IS NULL OR p_action NOT IN ('join','poll','accept','leave','pass','block','report') THEN
    RAISE EXCEPTION 'Invalid live action'; END IF;
  -- Serialize assignment and cancellation so a user cannot be paired twice.
  PERFORM pg_advisory_xact_lock(hashtextextended('vero:live:queue',0));
  DELETE FROM public.vero_live_presence WHERE lease_until<=now();
  DELETE FROM public.vero_video_calls WHERE left(room,5)='live:' AND least(caller_until,recipient_until)<=now();
  SELECT * INTO me FROM public.vero_live_presence WHERE user_id=viewer;
  IF me.user_id IS NOT NULL AND me.ticket<>p_ticket THEN RETURN jsonb_build_object('state','busy'); END IF;
  IF me.user_id IS NULL THEN
    IF p_action<>'join' THEN RETURN jsonb_build_object('state','ended'); END IF;
    INSERT INTO public.vero_live_presence(user_id,ticket,lease_until)
      VALUES(viewer,p_ticket,now()+interval '20 seconds') RETURNING * INTO me;
  END IF;
  peer:=me.peer;
  IF p_action IN ('leave','pass','block','report') THEN
    IF peer IS NOT NULL AND p_action IN ('pass','block','report') THEN
      IF p_action='report' THEN
        IF coalesce(char_length(btrim(p_reason)),0) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Invalid report'; END IF;
        INSERT INTO public.reports (reporter_id,reported_profile_id,reason)
          VALUES (viewer,peer,btrim(p_reason)) ON CONFLICT (reporter_id,reported_profile_id) DO NOTHING;
      END IF;
      IF p_action IN ('block','report') THEN
        UPDATE public.connections c SET status='blocked' WHERE c.id::text=me.chemistry_match
          AND EXISTS (SELECT FROM public.connection_members m WHERE m.connection_id=c.id AND m.profile_id=viewer)
          AND EXISTS (SELECT FROM public.connection_members m WHERE m.connection_id=c.id AND m.profile_id=peer);
      END IF;
      INSERT INTO public.vero_live_exclusions VALUES (least(viewer,peer),greatest(viewer,peer),
        CASE WHEN p_action='pass' THEN now()+interval '24 hours' ELSE 'infinity'::timestamptz END)
        ON CONFLICT (user_a,user_b) DO UPDATE SET until_at=greatest(vero_live_exclusions.until_at,excluded.until_at);
    END IF;
    DELETE FROM public.vero_live_presence WHERE user_id=viewer OR room=me.room;
    DELETE FROM public.vero_video_calls WHERE room=('live:'||me.room::text);
    RETURN jsonb_build_object('state','ended');
  END IF;
  UPDATE public.vero_live_presence SET lease_until=now()+interval '20 seconds' WHERE user_id=viewer;
  IF me.room IS NULL THEN
    IF p_action='accept' THEN RETURN jsonb_build_object('state','waiting'); END IF;
    SELECT * INTO other FROM public.vero_live_presence q WHERE q.room IS NULL AND q.user_id<>viewer
      AND q.lease_until>now() AND public.vero_live_pair_allowed(viewer,q.user_id)
      ORDER BY q.joined_at,q.user_id LIMIT 1;
    IF other.user_id IS NULL THEN RETURN jsonb_build_object('state','waiting'); END IF;
    new_room:=gen_random_uuid();
    UPDATE public.vero_live_presence SET room=new_room,peer=other.user_id,accept_until=now()+interval '45 seconds'
      WHERE user_id=viewer RETURNING * INTO me;
    UPDATE public.vero_live_presence SET room=new_room,peer=viewer,accept_until=me.accept_until WHERE user_id=other.user_id;
  END IF;
  SELECT * INTO other FROM public.vero_live_presence q WHERE q.user_id=me.peer AND q.room=me.room AND q.peer=viewer;
  IF other.user_id IS NULL OR NOT public.vero_live_pair_allowed(viewer,me.peer)
     OR (NOT (me.accepted AND other.accepted) AND me.accept_until<=now()) THEN
    DELETE FROM public.vero_live_presence WHERE room=me.room;
    DELETE FROM public.vero_video_calls WHERE room=('live:'||me.room::text);
    RETURN jsonb_build_object('state','ended');
  END IF;
  IF p_action='accept' THEN
    UPDATE public.vero_live_presence SET accepted=true WHERE user_id=viewer RETURNING * INTO me;
  END IF;
  SELECT coalesce(nullif(p.display_name,''),p.couple_name,'Perfil VERO') INTO peer_name FROM public.profiles p WHERE p.id=me.peer;
  RETURN jsonb_build_object('state',CASE WHEN me.accepted AND other.accepted THEN 'ready' ELSE 'offer' END,
    'room','live:'||me.room::text,'name',peer_name,'accepted',me.accepted,'initiator',viewer<me.peer);
END;
$$;


CREATE FUNCTION public.vero_live_chemistry(p_viewer uuid,p_room text,p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  me public.vero_live_presence%ROWTYPE;
  other public.vero_live_presence%ROWTYPE;
  match_id uuid; viewer_type public.profile_type; target_type public.profile_type;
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
    PERFORM pg_advisory_xact_lock(hashtextextended(least(p_viewer,me.peer)::text||greatest(p_viewer,me.peer)::text,0));
    IF NOT public.vero_live_pair_allowed(p_viewer,me.peer) THEN RAISE insufficient_privilege; END IF;
    SELECT profile_type INTO viewer_type FROM public.profiles WHERE id=p_viewer;
    SELECT profile_type INTO target_type FROM public.profiles WHERE id=me.peer;
    INSERT INTO public.connections(connection_type,status,initiated_by) VALUES(
      CASE WHEN viewer_type='couple' AND target_type='single' THEN 'two_to_one'::public.connection_type
        WHEN viewer_type='single' AND target_type='couple' THEN 'one_to_two'::public.connection_type
        WHEN viewer_type='couple' AND target_type='couple' THEN 'group'::public.connection_type
        ELSE 'one_to_one'::public.connection_type END,'matched',p_viewer) RETURNING id INTO match_id;
    INSERT INTO public.connection_members(connection_id,profile_id,role) VALUES
      (match_id,p_viewer,viewer_type::text::public.member_role),
      (match_id,me.peer,target_type::text::public.member_role);
    INSERT INTO public.profile_interactions(actor_id,target_id,interaction_type) VALUES
      (p_viewer,me.peer,'like'),(me.peer,p_viewer,'like')
      ON CONFLICT ON CONSTRAINT profile_interactions_actor_id_target_id_key DO UPDATE SET interaction_type='like';
    conversation:=match_id::text;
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
