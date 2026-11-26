-- Returning members must re-enter the room password when rejoining.
-- This ensures the password is validated before the client derives its local AES key.
CREATE OR REPLACE FUNCTION public.join_room(
  p_code text,
  p_display_name text,
  p_session_id text,
  p_password text DEFAULT NULL::text
)
RETURNS TABLE(
  id uuid,
  code text,
  creator_name text,
  max_members integer,
  member_count integer,
  closed boolean,
  created_at timestamp with time zone,
  is_creator boolean,
  has_password boolean,
  expires_at timestamp with time zone
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_room public.rooms;
  v_existing_member integer;
  v_member_count integer;
  v_is_creator boolean;
  v_name text;
BEGIN
  PERFORM public.cleanup_expired_rooms();
  v_name := left(trim(coalesce(p_display_name, '')), 24);
  IF length(v_name) = 0 THEN RAISE EXCEPTION 'NAME_REQUIRED'; END IF;
  IF p_session_id IS NULL OR length(trim(p_session_id)) < 16 THEN
    RAISE EXCEPTION 'SESSION_REQUIRED';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms r
  WHERE r.code = upper(trim(p_code)) AND r.closed = false
  FOR UPDATE;
  IF v_room.id IS NULL THEN RAISE EXCEPTION 'ROOM_NOT_FOUND'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.room_bans b
    WHERE b.room_id = v_room.id AND b.session_id = p_session_id
  ) THEN
    RAISE EXCEPTION 'BANNED';
  END IF;

  SELECT count(*)::integer INTO v_member_count
  FROM public.room_members rm WHERE rm.room_id = v_room.id;
  IF v_room.member_count IS DISTINCT FROM v_member_count THEN
    UPDATE public.rooms
    SET member_count = v_member_count
    WHERE public.rooms.id = v_room.id
    RETURNING * INTO v_room;
  END IF;

  SELECT count(*)::integer INTO v_existing_member
  FROM public.room_members rm
  WHERE rm.room_id = v_room.id AND rm.session_id = p_session_id;

  -- Check the password for new and returning members alike.
  IF v_room.password_hash IS NOT NULL AND
     (p_password IS NULL OR
      v_room.password_hash <> extensions.crypt(p_password, v_room.password_hash)) THEN
    RAISE EXCEPTION 'WRONG_PASSWORD';
  END IF;

  IF v_existing_member = 0 THEN
    IF EXISTS (
      SELECT 1 FROM public.room_members rm
      WHERE rm.room_id = v_room.id AND lower(rm.display_name) = lower(v_name)
    ) THEN
      RAISE EXCEPTION 'NAME_TAKEN';
    END IF;
    IF v_member_count >= v_room.max_members THEN RAISE EXCEPTION 'ROOM_FULL'; END IF;

    INSERT INTO public.room_members(room_id, session_id, display_name, is_creator)
    VALUES (v_room.id, p_session_id, v_name, false);

    SELECT count(*)::integer INTO v_member_count
    FROM public.room_members rm WHERE rm.room_id = v_room.id;
    UPDATE public.rooms
    SET member_count = v_member_count
    WHERE public.rooms.id = v_room.id
    RETURNING * INTO v_room;
  END IF;

  SELECT rm.is_creator INTO v_is_creator
  FROM public.room_members rm
  WHERE rm.room_id = v_room.id AND rm.session_id = p_session_id;

  RETURN QUERY
  SELECT v_room.id, v_room.code, v_room.creator_name, v_room.max_members,
    v_room.member_count, v_room.closed, v_room.created_at,
    coalesce(v_is_creator, false),
    (v_room.password_hash IS NOT NULL),
    v_room.expires_at;
END;
$function$;
