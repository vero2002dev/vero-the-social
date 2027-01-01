BEGIN;
CREATE TABLE public.vero_turn_issuance (
  user_id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
  window_start timestamptz NOT NULL,
  issued integer NOT NULL CHECK (issued BETWEEN 1 AND 8)
);
ALTER TABLE public.vero_turn_issuance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vero_turn_issuance FROM PUBLIC,anon,authenticated,service_role;

-- Credentials are available only in a currently authorized room. The
-- server-side counter limits issuance even across serverless instances.
CREATE FUNCTION public.vero_turn_access(p_room text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  viewer uuid:=auth.uid();
  minute_start timestamptz:=date_trunc('minute',clock_timestamp());
  issued_count integer;
BEGIN
  IF viewer IS NULL OR p_room IS NULL OR length(p_room)>64 OR NOT public.is_verified(viewer)
    OR public.vero_video_peer(p_room) IS NULL THEN RETURN 'denied'; END IF;
  INSERT INTO public.vero_turn_issuance(user_id,window_start,issued)
    VALUES(viewer,minute_start,1)
  ON CONFLICT (user_id) DO UPDATE SET
    window_start=excluded.window_start,
    issued=CASE WHEN vero_turn_issuance.window_start=excluded.window_start THEN vero_turn_issuance.issued+1 ELSE 1 END
    WHERE vero_turn_issuance.window_start<>excluded.window_start OR vero_turn_issuance.issued<8
  RETURNING issued INTO issued_count;
  RETURN CASE WHEN issued_count IS NULL THEN 'limited' ELSE 'allowed' END;
END;
$$;
REVOKE ALL ON FUNCTION public.vero_turn_access(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.vero_turn_access(text) TO authenticated;
COMMIT;
