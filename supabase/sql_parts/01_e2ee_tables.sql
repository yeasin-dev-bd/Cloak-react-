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
