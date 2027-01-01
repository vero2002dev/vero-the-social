BEGIN;

-- A private presence row per account and an expiring mutual invitation.
CREATE TABLE public.vero_live_presence (
  user_id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
  ticket uuid NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz NOT NULL,
  room uuid,
  peer uuid REFERENCES auth.users ON DELETE CASCADE,
  accept_until timestamptz,
  accepted boolean NOT NULL DEFAULT false,
  CHECK ((room IS NULL AND peer IS NULL AND accept_until IS NULL AND NOT accepted)
    OR (room IS NOT NULL AND peer IS NOT NULL AND peer<>user_id AND accept_until IS NOT NULL))
);
CREATE INDEX vero_live_waiting ON public.vero_live_presence(joined_at) WHERE room IS NULL;
CREATE INDEX vero_live_room ON public.vero_live_presence(room);
CREATE INDEX vero_live_lease ON public.vero_live_presence(lease_until);
CREATE INDEX vero_live_signal_expiry ON public.vero_video_calls(least(caller_until,recipient_until)) WHERE left(room,5)='live:';
CREATE TABLE public.vero_live_exclusions (
  user_a uuid REFERENCES auth.users ON DELETE CASCADE,
  user_b uuid REFERENCES auth.users ON DELETE CASCADE,
  until_at timestamptz NOT NULL,
  PRIMARY KEY (user_a,user_b),
  CHECK (user_a<user_b)
);
ALTER TABLE public.vero_live_presence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vero_live_exclusions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vero_live_presence, public.vero_live_exclusions FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.vero_live_pair_allowed(a uuid,b uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT a<>b AND public.is_verified(a) AND public.is_verified(b)
    AND NOT EXISTS (SELECT FROM public.reports r WHERE (r.reporter_id,r.reported_profile_id) IN ((a,b),(b,a)))
    AND NOT EXISTS (
      SELECT FROM public.connection_members x JOIN public.connection_members y USING(connection_id)
      JOIN public.connections c ON c.id=x.connection_id WHERE x.profile_id=a AND y.profile_id=b
        AND c.status IN ('matched','blocked'))
    AND NOT EXISTS (SELECT FROM public.vero_live_exclusions x
      WHERE x.user_a=least(a,b) AND x.user_b=greatest(a,b) AND x.until_at>now());
$$;

CREATE FUNCTION public.vero_live_peer(p_room text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT me.peer FROM public.vero_live_presence me
  JOIN public.vero_live_presence other ON other.user_id=me.peer AND other.peer=me.user_id AND other.room=me.room
  WHERE me.user_id=auth.uid() AND ('live:'||me.room::text)=p_room
    AND me.lease_until>now() AND other.lease_until>now() AND me.accepted AND other.accepted
    AND public.vero_live_pair_allowed(me.user_id,other.user_id);
$$;

CREATE OR REPLACE FUNCTION public.vero_video_peer(p_room text) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF left(p_room,5)='live:' THEN RETURN public.vero_live_peer(p_room); END IF;
  RETURN (SELECT member.profile_id FROM public.connection_members member
  WHERE member.connection_id::text = p_room AND member.profile_id <> auth.uid()
    AND public.can_use_matched_connection(member.connection_id)
    AND NOT EXISTS (SELECT FROM public.reports r WHERE
      (r.reporter_id, r.reported_profile_id) IN ((auth.uid(), member.profile_id), (member.profile_id, auth.uid()))) LIMIT 1);
END;
$$;

CREATE FUNCTION public.vero_live_queue(p_ticket uuid,p_action text,p_reason text DEFAULT '')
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
        NULL;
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

REVOKE ALL ON FUNCTION public.vero_live_pair_allowed(uuid,uuid),public.vero_live_peer(text),
  public.vero_live_queue(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.vero_live_queue(uuid,text,text) TO authenticated;
COMMIT;
