BEGIN;
-- Self-declared discovery metadata and preferences. Exact birth date stays private.
CREATE TABLE public.vero_discovery_settings (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  birth_date date CHECK (birth_date IS NULL OR birth_date BETWEEN (current_date-interval '120 years')::date AND (current_date-interval '18 years')::date),
  gender text CHECK (gender IN ('woman','man','nonbinary','other')),
  country text CHECK (country=ANY(ARRAY['AW','AF','AO','AI','AX','AL','AD','AE','AR','AM','AS','AQ','TF','AG','AU','AT','AZ','BI','BE','BJ','BQ','BF','BD','BG','BH','BS','BA','BL','BY','BZ','BM','BO','BR','BB','BN','BT','BV','BW','CF','CA','CC','CH','CL','CN','CI','CM','CD','CG','CK','CO','KM','CV','CR','CU','CW','CX','KY','CY','CZ','DE','DJ','DM','DK','DO','DZ','EC','EG','ER','EH','ES','EE','ET','FI','FJ','FK','FR','FO','FM','GA','GB','GE','GG','GH','GI','GN','GP','GM','GW','GQ','GR','GD','GL','GT','GF','GU','GY','HK','HM','HN','HR','HT','HU','ID','IM','IN','IO','IE','IR','IQ','IS','IL','IT','JM','JE','JO','JP','KZ','KE','KG','KH','KI','KN','KR','KW','LA','LB','LR','LY','LC','LI','LK','LS','LT','LU','LV','MO','MF','MA','MC','MD','MG','MV','MX','MH','MK','ML','MT','MM','ME','MN','MP','MZ','MR','MS','MQ','MU','MW','MY','YT','NA','NC','NE','NF','NG','NI','NU','NL','NO','NP','NR','NZ','OM','PK','PA','PN','PE','PH','PW','PG','PL','PR','KP','PT','PY','PS','PF','QA','RE','RO','RU','RW','SA','SD','SN','SG','GS','SH','SJ','SB','SL','SV','SM','SO','PM','RS','SS','ST','SR','SK','SI','SE','SZ','SX','SC','SY','TC','TD','TG','TH','TJ','TK','TM','TL','TO','TT','TN','TR','TV','TW','TZ','UG','UA','UM','UY','US','UZ','VA','VC','VE','VG','VI','VN','VU','WF','WS','YE','ZA','ZM','ZW']::text[])),
  city text CHECK (city IS NULL OR (length(btrim(city)) BETWEEN 1 AND 100 AND country IS NOT NULL)),
  want_kind text NOT NULL DEFAULT 'all' CHECK (want_kind IN ('all','single','couple')),
  want_gender text NOT NULL DEFAULT 'all' CHECK (want_gender IN ('all','woman','man','nonbinary','other')),
  age_min integer CHECK (age_min BETWEEN 18 AND 120),
  age_max integer CHECK (age_max BETWEEN 18 AND 120),
  region text NOT NULL DEFAULT 'global' CHECK (region IN ('global','countries','city')),
  countries text[] NOT NULL DEFAULT '{}' CHECK (array_position(countries,NULL) IS NULL AND cardinality(countries)<=249 AND countries<@ARRAY['AW','AF','AO','AI','AX','AL','AD','AE','AR','AM','AS','AQ','TF','AG','AU','AT','AZ','BI','BE','BJ','BQ','BF','BD','BG','BH','BS','BA','BL','BY','BZ','BM','BO','BR','BB','BN','BT','BV','BW','CF','CA','CC','CH','CL','CN','CI','CM','CD','CG','CK','CO','KM','CV','CR','CU','CW','CX','KY','CY','CZ','DE','DJ','DM','DK','DO','DZ','EC','EG','ER','EH','ES','EE','ET','FI','FJ','FK','FR','FO','FM','GA','GB','GE','GG','GH','GI','GN','GP','GM','GW','GQ','GR','GD','GL','GT','GF','GU','GY','HK','HM','HN','HR','HT','HU','ID','IM','IN','IO','IE','IR','IQ','IS','IL','IT','JM','JE','JO','JP','KZ','KE','KG','KH','KI','KN','KR','KW','LA','LB','LR','LY','LC','LI','LK','LS','LT','LU','LV','MO','MF','MA','MC','MD','MG','MV','MX','MH','MK','ML','MT','MM','ME','MN','MP','MZ','MR','MS','MQ','MU','MW','MY','YT','NA','NC','NE','NF','NG','NI','NU','NL','NO','NP','NR','NZ','OM','PK','PA','PN','PE','PH','PW','PG','PL','PR','KP','PT','PY','PS','PF','QA','RE','RO','RU','RW','SA','SD','SN','SG','GS','SH','SJ','SB','SL','SV','SM','SO','PM','RS','SS','ST','SR','SK','SI','SE','SZ','SX','SC','SY','TC','TD','TG','TH','TJ','TK','TM','TL','TO','TT','TN','TR','TV','TW','TZ','UG','UA','UM','UY','US','UZ','VA','VC','VE','VG','VI','VN','VU','WF','WS','YE','ZA','ZM','ZW']::text[]),
  CHECK (age_min IS NULL OR age_max IS NULL OR age_min<=age_max),
  CHECK (region<>'countries' OR cardinality(countries)>0),
  CHECK (region<>'city' OR (country IS NOT NULL AND city IS NOT NULL))
);
ALTER TABLE public.vero_discovery_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vero_discovery_settings FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.vero_discovery_settings TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.vero_discovery_settings TO service_role;
CREATE POLICY vero_discovery_own_read ON public.vero_discovery_settings FOR SELECT TO authenticated
  USING (user_id=(select auth.uid()) AND public.is_verified((select auth.uid())));
CREATE POLICY vero_discovery_own_insert ON public.vero_discovery_settings FOR INSERT TO authenticated
  WITH CHECK (user_id=(select auth.uid()) AND public.is_verified((select auth.uid())));
CREATE POLICY vero_discovery_own_update ON public.vero_discovery_settings FOR UPDATE TO authenticated
  USING (user_id=(select auth.uid()) AND public.is_verified((select auth.uid())))
  WITH CHECK (user_id=(select auth.uid()) AND public.is_verified((select auth.uid())));

-- Internal only; callers already verify identity and block/report status.
CREATE FUNCTION public.vero_discovery_accepts(p_viewer uuid,p_candidate uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce((
    SELECT
      (v.want_kind IS NULL OR v.want_kind='all' OR v.want_kind=p.profile_type::text)
      AND (v.want_gender IS NULL OR v.want_gender='all' OR v.want_gender=t.gender)
      AND (v.age_min IS NULL OR extract(year FROM age(current_date,t.birth_date))>=v.age_min)
      AND (v.age_max IS NULL OR extract(year FROM age(current_date,t.birth_date))<=v.age_max)
      AND (v.region IS NULL OR v.region='global'
        OR (v.region='countries' AND t.country=ANY(v.countries))
        OR (v.region='city' AND v.country=t.country AND lower(btrim(v.city))=lower(btrim(t.city))))
    FROM public.profiles p
    LEFT JOIN public.vero_discovery_settings v ON v.user_id=p_viewer
    LEFT JOIN public.vero_discovery_settings t ON t.user_id=p.id
    WHERE p.id=p_candidate
  ),false);
$$;
REVOKE ALL ON FUNCTION public.vero_discovery_accepts(uuid,uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.vero_connections()
RETURNS TABLE(person_id uuid, name text, avatar text, profile_kind text, match_status text,
  requested_by_me boolean, room_id text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id, coalesce(nullif(p.display_name, ''), p.nickname, 'Perfil VERO'), p.avatar_url,
    p.profile_type::text, m.status, m.vero_requested_by = auth.uid(), c.id::text
  FROM public.profiles p
  LEFT JOIN public.matches m ON m.user1 = least(auth.uid(), p.id) AND m.user2 = greatest(auth.uid(), p.id)
  LEFT JOIN public.conversations c ON c.match_id = m.id
  WHERE p.id <> auth.uid() AND public.is_verified(auth.uid()) AND public.is_verified(p.id)
    AND NOT public._is_blocked(auth.uid(), p.id)
    AND ((m.id IS NULL AND p.vero_discoverable AND public.vero_discovery_accepts(auth.uid(),p.id) AND EXISTS (
      SELECT FROM public.profiles viewer WHERE viewer.id = auth.uid() AND viewer.vero_discoverable
    )) OR (m.vero_requested_by IS NOT NULL AND (m.status = 'active' OR (m.status = 'pending' AND m.expires_at > now()))))
  ORDER BY (m.id IS NULL), p.created_at DESC NULLS LAST, p.id
  LIMIT 60;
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
        INSERT INTO public.reports (reporter,reported,reason) VALUES (viewer,peer,btrim(p_reason));
      END IF;
      IF p_action IN ('block','report') THEN
        INSERT INTO public.blocks (blocker,blocked) VALUES (viewer,peer) ON CONFLICT DO NOTHING;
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
      AND public.vero_discovery_accepts(viewer,q.user_id) AND public.vero_discovery_accepts(q.user_id,viewer)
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
  SELECT coalesce(nullif(p.display_name,''),p.nickname,'Perfil VERO') INTO peer_name FROM public.profiles p WHERE p.id=me.peer;
  RETURN jsonb_build_object('state',CASE WHEN me.accepted AND other.accepted THEN 'ready' ELSE 'offer' END,
    'room','live:'||me.room::text,'name',peer_name,'accepted',me.accepted,'initiator',viewer<me.peer);
END;
$$;
COMMIT;
