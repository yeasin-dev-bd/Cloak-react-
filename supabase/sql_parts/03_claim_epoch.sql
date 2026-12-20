create or replace function public.claim_key_epoch(
  p_room_id uuid,
  p_session_id text,
  p_expected_epoch int
)
returns table(
  epoch int,
  claimed boolean,
  ready boolean
)
language plpgsql
security definer
set search_path to 'public'
as $function$
#variable_conflict use_column
declare
  v_closed boolean;
  v_epoch int;
  v_inserted int;
  v_claimed_by text;
  v_claimed_at timestamptz;
  v_ready_at timestamptz;
begin
  if p_room_id is null or p_session_id is null or length(trim(p_session_id)) < 16 then
    raise exception 'SESSION_REQUIRED';
  end if;
  if p_expected_epoch is null or p_expected_epoch < 0 or p_expected_epoch > 1000000 then
    raise exception 'INVALID_EPOCH';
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

  v_epoch := p_expected_epoch + 1;

  insert into public.room_key_epochs(room_id, epoch, claimed_by, claimed_at)
  values (p_room_id, v_epoch, p_session_id, now())
  on conflict (room_id, epoch) do nothing;

  get diagnostics v_inserted = row_count;
  if v_inserted = 1 then
    return query select v_epoch, true, false;
    return;
  end if;

  select e.claimed_by, e.claimed_at, e.ready_at
    into v_claimed_by, v_claimed_at, v_ready_at
  from public.room_key_epochs e
  where e.room_id = p_room_id and e.epoch = v_epoch
  for update;

  if v_ready_at is not null then
    return query select v_epoch, false, true;
    return;
  end if;

  if v_claimed_at < now() - interval '30 seconds' then
    update public.room_key_epochs e
    set claimed_by = p_session_id,
        claimed_at = now()
    where e.room_id = p_room_id and e.epoch = v_epoch;

    return query select v_epoch, true, false;
    return;
  end if;

  return query select v_epoch, false, false;
  return;
end;
$function$;
