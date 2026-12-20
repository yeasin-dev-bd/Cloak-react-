create or replace function public.publish_key_epoch(
  p_room_id uuid,
  p_session_id text,
  p_epoch int,
  p_wraps jsonb
)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_closed boolean;
  v_claimed_by text;
  v_ready_at timestamptz;
begin
  if p_room_id is null or p_session_id is null or length(trim(p_session_id)) < 16 then
    raise exception 'SESSION_REQUIRED';
  end if;
  if p_epoch is null or p_epoch < 1 or p_epoch > 1000001 then
    raise exception 'INVALID_EPOCH';
  end if;
  if p_wraps is null or jsonb_typeof(p_wraps) <> 'array'
     or jsonb_array_length(p_wraps) < 1 or jsonb_array_length(p_wraps) > 10000 then
    raise exception 'INVALID_WRAPS';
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

  select e.claimed_by, e.ready_at
    into v_claimed_by, v_ready_at
  from public.room_key_epochs e
  where e.room_id = p_room_id and e.epoch = p_epoch
  for update;
  if not found then
    raise exception 'EPOCH_NOT_FOUND';
  end if;
  if v_ready_at is not null then
    raise exception 'EPOCH_ALREADY_READY';
  end if;
  if v_claimed_by <> p_session_id then
    raise exception 'NOT_EPOCH_CLAIMER';
  end if;

  if not exists (
    select 1
    from jsonb_array_elements(p_wraps) w
    where jsonb_typeof(w) = 'object'
      and w ->> 'member_ref' = md5(p_room_id::text || ':' || p_session_id)
      and length(coalesce(w ->> 'wrapped_key', '')) between 20 and 8192
  ) then
    raise exception 'OWN_WRAP_REQUIRED';
  end if;

  insert into public.room_wrapped_keys(
    room_id, epoch, recipient_session_id, wrapped_key, wrapped_by
  )
  select p_room_id, p_epoch, s.session_id, s.wrapped_key, p_session_id
  from (
    select distinct on (rm.session_id)
      rm.session_id,
      w ->> 'wrapped_key' as wrapped_key
    from jsonb_array_elements(p_wraps) w
    join public.room_members rm
      on rm.room_id = p_room_id
     and md5(p_room_id::text || ':' || rm.session_id) = w ->> 'member_ref'
    where jsonb_typeof(w) = 'object'
      and length(coalesce(w ->> 'wrapped_key', '')) between 20 and 8192
    order by rm.session_id
  ) s
  on conflict (room_id, epoch, recipient_session_id) do update
    set wrapped_key = excluded.wrapped_key,
        wrapped_by = excluded.wrapped_by;

  update public.room_key_epochs e
  set ready_at = now()
  where e.room_id = p_room_id and e.epoch = p_epoch;

  return true;
end;
$function$;

create or replace function public.submit_wrapped_keys(
  p_room_id uuid,
  p_session_id text,
  p_epoch int,
  p_wraps jsonb
)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_closed boolean;
  v_ready_at timestamptz;
  v_count int;
begin
  if p_room_id is null or p_session_id is null or length(trim(p_session_id)) < 16 then
    raise exception 'SESSION_REQUIRED';
  end if;
  if p_epoch is null or p_epoch < 1 or p_epoch > 1000001 then
    raise exception 'INVALID_EPOCH';
  end if;
  if p_wraps is null or jsonb_typeof(p_wraps) <> 'array'
     or jsonb_array_length(p_wraps) < 1 or jsonb_array_length(p_wraps) > 10000 then
    raise exception 'INVALID_WRAPS';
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

  select e.ready_at into v_ready_at
  from public.room_key_epochs e
  where e.room_id = p_room_id and e.epoch = p_epoch;
  if not found then
    raise exception 'EPOCH_NOT_FOUND';
  end if;
  if v_ready_at is null then
    raise exception 'EPOCH_NOT_READY';
  end if;

  insert into public.room_wrapped_keys(
    room_id, epoch, recipient_session_id, wrapped_key, wrapped_by
  )
  select p_room_id, p_epoch, s.session_id, s.wrapped_key, p_session_id
  from (
    select distinct on (rm.session_id)
      rm.session_id,
      w ->> 'wrapped_key' as wrapped_key
    from jsonb_array_elements(p_wraps) w
    join public.room_members rm
      on rm.room_id = p_room_id
     and md5(p_room_id::text || ':' || rm.session_id) = w ->> 'member_ref'
    where jsonb_typeof(w) = 'object'
      and length(coalesce(w ->> 'wrapped_key', '')) between 20 and 8192
    order by rm.session_id
  ) s
  on conflict (room_id, epoch, recipient_session_id) do update
    set wrapped_key = excluded.wrapped_key,
        wrapped_by = excluded.wrapped_by;

  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

create or replace function public.get_my_wrapped_keys(
  p_room_id uuid,
  p_session_id text
)
returns table(
  epoch int,
  wrapped_key text,
  ready boolean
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
    w.epoch,
    w.wrapped_key,
    e.ready_at is not null
  from public.room_wrapped_keys w
  join public.room_key_epochs e
    on e.room_id = w.room_id and e.epoch = w.epoch
  where w.room_id = p_room_id
    and w.recipient_session_id = p_session_id
  order by w.epoch;
end;
$function$;

create or replace function public.get_key_epoch_state(
  p_room_id uuid,
  p_session_id text
)
returns table(
  current_epoch int,
  ready boolean
)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_epoch int;
  v_ready boolean;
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

  select e.epoch, e.ready_at is not null
    into v_epoch, v_ready
  from public.room_key_epochs e
  where e.room_id = p_room_id
  order by e.epoch desc
  limit 1;

  if not found then
    return query select 0, false;
    return;
  end if;

  return query select v_epoch, v_ready;
  return;
end;
$function$;
