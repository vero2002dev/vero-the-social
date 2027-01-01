BEGIN;
-- Entitlements are granted by the trusted billing/admin service, never by clients.
CREATE TABLE public.vero_premium_entitlements (
  user_id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
  active_until timestamptz NOT NULL
);
CREATE TABLE public.vero_live_usage (
  user_id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
  usage_day date NOT NULL,
  encounters integer NOT NULL CHECK (encounters BETWEEN 0 AND 150)
);
ALTER TABLE public.vero_premium_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vero_live_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vero_premium_entitlements,public.vero_live_usage FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.vero_premium_entitlements TO service_role;
GRANT SELECT ON public.vero_live_usage TO service_role;

CREATE FUNCTION public.vero_live_limit(p_user uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN EXISTS (SELECT FROM public.vero_premium_entitlements WHERE user_id=p_user AND active_until>now()) THEN 150 ELSE 20 END;
$$;
CREATE FUNCTION public.vero_live_used(p_user uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce((SELECT encounters FROM public.vero_live_usage WHERE user_id=p_user AND usage_day=(now() AT TIME ZONE 'UTC')::date),0);
$$;
CREATE FUNCTION public.vero_plan_status() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE viewer uuid:=auth.uid(); quota integer; used integer; expiry timestamptz;
BEGIN
 IF viewer IS NULL OR NOT public.is_verified(viewer) THEN RAISE insufficient_privilege; END IF;
 quota:=public.vero_live_limit(viewer); used:=public.vero_live_used(viewer);
 SELECT active_until INTO expiry FROM public.vero_premium_entitlements WHERE user_id=viewer AND active_until>now();
 RETURN jsonb_build_object('plan',CASE WHEN quota=150 THEN 'premium' ELSE 'free' END,
   'limit',quota,'used',used,'remaining',greatest(0,quota-used),'active_until',expiry,
   'reset_at',(((now() AT TIME ZONE 'UTC')::date+1)::timestamp AT TIME ZONE 'UTC'));
END;
$$;
REVOKE ALL ON FUNCTION public.vero_live_limit(uuid),public.vero_live_used(uuid),public.vero_plan_status() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.vero_plan_status() TO authenticated;

-- One encounter is consumed when a new mutual invitation is assigned.
-- Polling, accepting, reconnecting and private calls never debit the count again.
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
    IF public.vero_live_used(viewer)>=public.vero_live_limit(viewer) THEN RETURN jsonb_build_object('state','limit'); END IF;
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
    IF public.vero_live_used(viewer)>=public.vero_live_limit(viewer) THEN
      DELETE FROM public.vero_live_presence WHERE user_id=viewer;
      RETURN jsonb_build_object('state','limit');
    END IF;
    IF p_action='accept' THEN RETURN jsonb_build_object('state','waiting'); END IF;
    SELECT * INTO other FROM public.vero_live_presence q WHERE q.room IS NULL AND q.user_id<>viewer
      AND q.lease_until>now() AND public.vero_live_used(q.user_id)<public.vero_live_limit(q.user_id)
      AND public.vero_live_pair_allowed(viewer,q.user_id)
      AND public.vero_discovery_accepts(viewer,q.user_id) AND public.vero_discovery_accepts(q.user_id,viewer)
      ORDER BY q.joined_at,q.user_id LIMIT 1;
    IF other.user_id IS NULL THEN RETURN jsonb_build_object('state','waiting'); END IF;
    -- The existing global queue transaction lock serializes both debits and assignment.
    INSERT INTO public.vero_live_usage(user_id,usage_day,encounters)
      VALUES (viewer,(now() AT TIME ZONE 'UTC')::date,1),(other.user_id,(now() AT TIME ZONE 'UTC')::date,1)
      ON CONFLICT (user_id) DO UPDATE SET
        encounters=CASE WHEN vero_live_usage.usage_day=excluded.usage_day THEN vero_live_usage.encounters+1 ELSE 1 END,
        usage_day=excluded.usage_day;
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

COMMIT;
