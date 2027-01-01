BEGIN;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS vero_discoverable boolean NOT NULL DEFAULT false;

ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS vero_requested_by uuid REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.matches ADD CONSTRAINT vero_request_participant
  CHECK (vero_requested_by IS NULL OR vero_requested_by IN (user1, user2));

-- Existing match RPCs must leave requests created by this flow to its recipient.
CREATE OR REPLACE FUNCTION public.protect_vero_match()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status = 'blocked' AND auth.uid() IN (OLD.user1, OLD.user2)
    AND (to_jsonb(NEW) - 'status') = (to_jsonb(OLD) - 'status') THEN RETURN NEW; END IF;
  IF auth.uid() IS NOT NULL AND (
    (TG_OP = 'INSERT' AND NEW.vero_requested_by IS NOT NULL)
    OR (TG_OP = 'UPDATE' AND (OLD.vero_requested_by IS NOT NULL OR NEW.vero_requested_by IS NOT NULL))
  ) THEN RAISE EXCEPTION 'This match must be managed through VERO Connect' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END;
$$;

-- The server invokes these RPCs with its service client after validating the browser session.
CREATE TRIGGER protect_vero_match BEFORE INSERT OR UPDATE ON public.matches
  FOR EACH ROW EXECUTE FUNCTION public.protect_vero_match();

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
    AND ((m.id IS NULL AND p.vero_discoverable AND EXISTS (
      SELECT FROM public.profiles viewer WHERE viewer.id = auth.uid() AND viewer.vero_discoverable
    )) OR (m.vero_requested_by IS NOT NULL AND (m.status = 'active' OR (m.status = 'pending' AND m.expires_at > now()))))
  ORDER BY (m.id IS NULL), p.created_at DESC NULLS LAST, p.id
  LIMIT 60;
$$;

CREATE OR REPLACE FUNCTION public.vero_connection_action(p_viewer uuid, p_target uuid, p_action text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  match public.matches%ROWTYPE;
BEGIN
  IF p_target IS NULL OR p_target = p_viewer OR NOT public.is_verified(p_viewer)
     OR NOT public.is_verified(p_target) OR public._is_blocked(p_viewer, p_target)
     OR p_action IS NULL OR p_action NOT IN ('request', 'accept', 'reject') THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('vero:' || least(p_viewer, p_target)::text || greatest(p_viewer, p_target)::text, 0));
  SELECT * INTO match FROM public.matches WHERE user1 = least(p_viewer, p_target)
    AND user2 = greatest(p_viewer, p_target) FOR UPDATE;
  IF p_action = 'request' THEN
    IF FOUND OR 2 <> (SELECT count(*) FROM public.profiles WHERE id IN (p_viewer, p_target) AND vero_discoverable)
      THEN RETURN false; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('vero:request:' || p_viewer::text, 0));
    IF (SELECT count(*) FROM public.matches WHERE vero_requested_by = p_viewer
        AND created_at >= now() - interval '24 hours') >= 6 THEN RETURN false; END IF;
    INSERT INTO public.matches (user1, user2, status, expires_at, vero_requested_by)
      VALUES (least(p_viewer, p_target), greatest(p_viewer, p_target), 'pending', now() + interval '48 hours', p_viewer)
      ON CONFLICT (user1, user2) DO NOTHING;
    RETURN FOUND;
  END IF;

  IF NOT FOUND OR match.vero_requested_by IS DISTINCT FROM p_target OR match.status <> 'pending'
      OR match.expires_at <= now() THEN RETURN false; END IF;
  IF p_action = 'reject' THEN
    UPDATE public.matches SET status = 'expired' WHERE id = match.id;
  ELSE
    UPDATE public.matches SET status = 'active' WHERE id = match.id;
    INSERT INTO public.conversations (match_id) VALUES (match.id)
      ON CONFLICT (match_id) DO NOTHING;
  END IF;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.vero_room_participant(p_room bigint, p_viewer uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN p_viewer = m.user1 THEN m.user2 ELSE m.user1 END
  FROM public.conversations c JOIN public.matches m ON m.id = c.match_id
  WHERE c.id = p_room AND m.vero_requested_by IS NOT NULL AND m.status = 'active'
    AND (auth.uid() IS NULL OR auth.uid() = p_viewer) AND p_viewer IN (m.user1, m.user2)
    AND public.is_verified(m.user1) AND public.is_verified(m.user2)
    AND NOT public._is_blocked(m.user1, m.user2);
$$;

CREATE POLICY "VERO requires verified participants for managed messages" ON public.messages
  AS RESTRICTIVE FOR ALL TO authenticated USING (
    NOT EXISTS (SELECT FROM public.conversations c JOIN public.matches m ON m.id = c.match_id
      WHERE c.id = conversation_id AND m.vero_requested_by IS NOT NULL)
    OR public.vero_room_participant(conversation_id, auth.uid()) IS NOT NULL
  ) WITH CHECK (
    NOT EXISTS (SELECT FROM public.conversations c JOIN public.matches m ON m.id = c.match_id
      WHERE c.id = conversation_id AND m.vero_requested_by IS NOT NULL)
    OR (public.vero_room_participant(conversation_id, auth.uid()) IS NOT NULL AND type = 'text')
  );

CREATE OR REPLACE FUNCTION public.vero_room(p_room bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('name', coalesce(p.display_name, p.nickname, 'Perfil VERO'),
    'messages', coalesce((
      SELECT jsonb_agg(to_jsonb(recent) ORDER BY recent.id)
      FROM (SELECT m.id, m.sender_id = auth.uid() AS mine, m.text AS body, m.created_at
            FROM public.messages m WHERE m.conversation_id = p_room AND m.type = 'text'
            ORDER BY m.id DESC LIMIT 100) recent
    ), '[]'::jsonb))
  FROM public.profiles p WHERE p.id = public.vero_room_participant(p_room, auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.vero_room_action(p_viewer uuid, p_room bigint, p_action text, p_text text DEFAULT '')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE peer uuid;
BEGIN
  peer := public.vero_room_participant(p_room, p_viewer);
  IF peer IS NULL THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('vero:' || least(p_viewer, peer)::text || greatest(p_viewer, peer)::text, 0));
  IF public.vero_room_participant(p_room, p_viewer) IS DISTINCT FROM peer THEN RETURN false; END IF;
  IF p_action = 'send' AND char_length(btrim(p_text)) BETWEEN 1 AND 1000 THEN
    INSERT INTO public.messages (conversation_id, sender_id, type, text)
      VALUES (p_room, p_viewer, 'text', btrim(p_text));
    RETURN true;
  END IF;
  IF p_action = 'report' AND char_length(btrim(p_text)) BETWEEN 1 AND 500 THEN
    INSERT INTO public.reports (reporter, reported, reason) VALUES (p_viewer, peer, btrim(p_text));
  ELSIF p_action IS DISTINCT FROM 'block' THEN RETURN false;
  END IF;
  INSERT INTO public.blocks(blocker, blocked) VALUES (p_viewer, peer) ON CONFLICT DO NOTHING;
  UPDATE public.matches SET status = 'blocked'
    WHERE id = (SELECT match_id FROM public.conversations WHERE id = p_room) AND vero_requested_by IS NOT NULL;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.vero_connections(), public.vero_room(bigint),
  public.vero_room_participant(bigint, uuid), public.vero_connection_action(uuid, uuid, text),
  public.vero_room_action(uuid, bigint, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vero_connections(), public.vero_room(bigint),
  public.vero_room_participant(bigint, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.vero_connection_action(uuid, uuid, text),
  public.vero_room_action(uuid, bigint, text, text) TO service_role;

COMMIT;
