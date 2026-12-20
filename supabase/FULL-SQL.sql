create table if not exists public.room_member_keys (
  room_id uuid not null references public.rooms(id) on delete cascade,
  session_id text not null,
  public_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (room_id, session_id)
);

create table if not exists public.room_key_epochs (
  room_id uuid not null references public.rooms(id) on delete cascade,
  epoch int not null check (epoch >= 1),
  claimed_by text not null,
  claimed_at timestamptz not null default now(),
  ready_at timestamptz,
  primary key (room_id, epoch)
);

create table if not exists public.room_wrapped_keys (
  room_id uuid not null references public.rooms(id) on delete cascade,
  epoch int not null check (epoch >= 1),
  recipient_session_id text not null,
  wrapped_key text not null,
  wrapped_by text not null,
  created_at timestamptz not null default now(),
  primary key (room_id, epoch, recipient_session_id),
  foreign key (room_id, epoch)
    references public.room_key_epochs(room_id, epoch) on delete cascade
);

create index if not exists idx_room_wrapped_keys_recipient
  on public.room_wrapped_keys(room_id, recipient_session_id);

create index if not exists idx_room_key_epochs_ready
  on public.room_key_epochs(room_id, epoch desc)
  where ready_at is not null;

alter table public.room_member_keys enable row level security;
alter table public.room_key_epochs enable row level security;
alter table public.room_wrapped_keys enable row level security;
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
revoke all on table public.room_member_keys from public, anon, authenticated;
revoke all on table public.room_key_epochs from public, anon, authenticated;
revoke all on table public.room_wrapped_keys from public, anon, authenticated;

revoke execute on function public.register_member_key(uuid, text, text) from public;
revoke execute on function public.get_room_key_directory(uuid, text) from public;
revoke execute on function public.claim_key_epoch(uuid, text, int) from public;
revoke execute on function public.publish_key_epoch(uuid, text, int, jsonb) from public;
revoke execute on function public.submit_wrapped_keys(uuid, text, int, jsonb) from public;
revoke execute on function public.get_my_wrapped_keys(uuid, text) from public;
revoke execute on function public.get_key_epoch_state(uuid, text) from public;

grant execute on function public.register_member_key(uuid, text, text) to anon, authenticated;
grant execute on function public.get_room_key_directory(uuid, text) to anon, authenticated;
grant execute on function public.claim_key_epoch(uuid, text, int) to anon, authenticated;
grant execute on function public.publish_key_epoch(uuid, text, int, jsonb) to anon, authenticated;
grant execute on function public.submit_wrapped_keys(uuid, text, int, jsonb) to anon, authenticated;
grant execute on function public.get_my_wrapped_keys(uuid, text) to anon, authenticated;
grant execute on function public.get_key_epoch_state(uuid, text) to anon, authenticated;
