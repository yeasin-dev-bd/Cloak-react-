create or replace function public.register_member_key(
  p_room_id uuid,
  p_session_id text,
  p_public_key text
)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_closed boolean;
begin
  if p_room_id is null or p_session_id is null or length(trim(p_session_id)) < 16 then
    raise exception 'SESSION_REQUIRED';
  end if;
  if p_public_key is null or length(p_public_key) < 20 or length(p_public_key) > 500 then
    raise exception 'INVALID_PUBLIC_KEY';
  end if;

  select r.closed into v_closed
  from public.rooms r
  where r.id = p_room_id;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if v_closed then
    raise exception 'ROOM_CLOSED';
  end if;

  if not exists (
    select 1
    from public.room_members rm
    where rm.room_id = p_room_id and rm.session_id = p_session_id
  ) then
    raise exception 'NOT_A_MEMBER';
  end if;

  insert into public.room_member_keys(room_id, session_id, public_key)
  values (p_room_id, p_session_id, p_public_key)
  on conflict (room_id, session_id) do update
    set public_key = excluded.public_key,
        updated_at = now();

  return true;
end;
$function$;

create or replace function public.get_room_key_directory(
  p_room_id uuid,
  p_session_id text
)
returns table(
  member_ref text,
  display_name text,
  is_me boolean,
  is_creator boolean,
  public_key text
)
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if p_room_id is null or p_session_id is null or length(trim(p_session_id)) < 16 then
    raise exception 'SESSION_REQUIRED';
  end if;

  if not exists (
    select 1 from public.rooms r where r.id = p_room_id
  ) then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if not exists (
    select 1
    from public.room_members rm
    where rm.room_id = p_room_id and rm.session_id = p_session_id
  ) then
    raise exception 'NOT_A_MEMBER';
  end if;

  return query
  select
    md5(p_room_id::text || ':' || rm.session_id),
    rm.display_name,
    rm.session_id = p_session_id,
    coalesce(rm.is_creator, false),
    k.public_key
  from public.room_members rm
  left join public.room_member_keys k
    on k.room_id = rm.room_id and k.session_id = rm.session_id
  where rm.room_id = p_room_id
  order by rm.joined_at nulls last, rm.display_name;
end;
$function$;
