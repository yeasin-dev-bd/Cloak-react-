# Cloak E2EE / TURN slice — schema assumptions and uncertainties

Scope: `supabase/sql_parts/01..05`, `supabase/sql_parts/verify_all.sql`, and
`supabase/functions/turn-credentials/`. Nothing here has been run against the
live Supabase project. The existing schema was inferred from frontend code
plus the one migration in `supabase/migrations/`
(`20261126131804_enforce_room_password_on_rejoin_20261126.sql`, the
`join_room` function). Every assumption below should be confirmed against the
live schema before these parts are applied.

## Assumed existing schema

1. `public.rooms` exists with `id uuid` as primary key (or at least a unique
   constraint). The new tables declare
   `room_id uuid references public.rooms(id) on delete cascade`; if
   `rooms.id` is not uuid, or has no unique constraint, Part 01 fails.
   Evidence: `join_room` returns `id uuid` and filters `r.id = ...`;
   frontend passes room ids around as uuid-shaped strings. The PK itself was
   never seen.
2. `public.rooms.closed boolean` exists and is non-null in practice.
   `join_room` filters `r.closed = false`. The new write RPCs treat
   `closed = true` as `ROOM_CLOSED`; if `closed` were NULL, the check
   `if v_closed then` would not fire and writes would proceed. If the column
   is nullable, consider `coalesce(r.closed, false)` semantics or a NOT NULL
   constraint — not changed here because the live definition is unknown.
3. `public.room_members(room_id, session_id, display_name, is_creator,
   joined_at)` exists with those exact column names and types
   (`room_id uuid`, `session_id text`, `display_name text`,
   `is_creator boolean`, `joined_at timestamptz`). Evidence: `join_room`
   inserts `(room_id, session_id, display_name, is_creator)`; `joined_at`
   was in the inferred schema and is used only for directory ordering
   (`order by rm.joined_at nulls last`). If `joined_at` does not exist,
   `get_room_key_directory` fails at runtime (plpgsql bodies are not fully
   validated at CREATE time) — drop it from the ORDER BY in that case.
4. `session_id` values are at least 16 characters. `join_room` enforces
   `length(trim(p_session_id)) < 16 → SESSION_REQUIRED`; all new RPCs and
   the Edge Function repeat that rule. If some legitimate session ids are
   shorter (e.g. legacy rows), those members cannot use the E2EE RPCs.
5. Membership row presence = authorization. The app uses the anon key with
   no Supabase Auth, so knowing `room_id` + a member's `session_id` is the
   credential, exactly as in existing RPCs (`poll_room`, `send_message`,
   etc.). The new RPCs follow the same model; they do not add a stronger
   identity than the rest of the app has.

## member_ref

6. The derivation of the existing `get_room_members.member_ref` (and
   `ban_member`'s `p_target_ref`) is **unknown** and deliberately not relied
   on. This slice defines its own:
   `member_ref = md5(room_id::text || ':' || session_id)`, used consistently
   in `get_room_key_directory`, `publish_key_epoch`, and
   `submit_wrapped_keys`. It is an opaque handle for addressing wraps without
   exposing `session_id`. Consequences:
   - The frontend must use the `member_ref` returned by
     `get_room_key_directory` when building `p_wraps`; it must not reuse
     `get_room_members` refs for key wraps unless the two derivations are
     confirmed identical.
   - md5 of a known room_id + a high-entropy session_id does not reveal the
     session_id, but it is a stable per-room pseudonym: anyone who later
     learns a session_id can confirm which member_ref was theirs. Same
     exposure class as the existing member_ref, presumably.
   - If the live `get_room_members` turns out to use the same md5 formula,
     the two refs coincide and nothing breaks.

## Cleanup / cascade behaviour

7. Deleting a room row cascades to the three new tables (FK
   `on delete cascade` from each to `rooms`, plus
   `room_wrapped_keys → room_key_epochs`). This assumes rooms are actually
   DELETEd at end of life (e.g. by `cleanup_expired_rooms()`, whose body was
   not seen). If rooms are only marked `closed` and kept forever, key
   material (public keys + wrapped keys) accumulates forever too; a periodic
   purge of closed/expired rooms' key rows would be needed. Wrapped keys are
   useless without members' private keys, but retaining them indefinitely is
   still unnecessary exposure.
8. Leaving/banning a member does **not** clean up their
   `room_member_keys` row or wraps addressed to them, because the existing
   `leave_room`/`ban_member` bodies were not modified (out of scope, and
   their definitions were not available). Effects:
   - `get_room_key_directory` only lists current `room_members`, so a departed
     member's stale public key is not shown and no new wraps are addressed to
     them (`publish`/`submit` only insert wraps for current members).
   - If the same `session_id` rejoins, its old public key row is reused until
     `register_member_key` upserts a fresh one. Frontend should re-register
     on every join.
   - Epoch rotation on member departure is a frontend/policy decision; the
     SQL only provides the claim/publish mechanics. A departed member who
     held epoch N's room key can still decrypt epoch N messages they
     captured; only rotating to epoch N+1 (and not wrapping it for them,
     which the current-member filter enforces) cuts them off.
9. Old epochs and their wraps are never pruned by this slice. Keeping every
   epoch lets late joiners/rejoiners decrypt history if a current member
   submits wraps for old epochs via `submit_wrapped_keys`. If the product
   decision is "no history for joiners", the frontend simply never submits
   old-epoch wraps; pruning SQL can be added later.

## Epoch claim semantics (frontend must match)

10. `claim_key_epoch(p_expected_epoch)` claims epoch `p_expected_epoch + 1`.
    Expected flow: read `get_key_epoch_state`; if `ready`, claim with
    `p_expected_epoch = current_epoch`; if not ready and you want to contest
    the pending epoch, claim with `p_expected_epoch = current_epoch - 1`.
    Initial state is `current_epoch = 0, ready = false`, so the first claim
    uses `p_expected_epoch = 0` and creates epoch 1.
11. Re-claiming your own fresh (<30s) claim returns
    `claimed = false, ready = false` (per spec: only a fresh insert or a
    stale takeover returns `claimed = true`). A claimer who reloads before
    publishing must wait out the 30s staleness window, then claim again to
    take over their own claim. Publishing does not require re-claiming:
    `publish_key_epoch` only checks `claimed_by = caller`, so a claimer who
    still knows the epoch can publish directly after a reload.
12. A claim never expires for publishing: if nobody took over, the original
    claimer can publish minutes later. If somebody did take over after 30s,
    the original claimer's publish fails with `NOT_EPOCH_CLAIMER`. The
    frontend should treat that as "someone else rotated; fetch wraps".
13. `get_key_epoch_state.ready` describes the **maximum** epoch, not the
    maximum ready epoch. `current_epoch = 5, ready = false` can coexist with
    a usable ready epoch 4; the frontend should keep using epoch 4 until 5
    becomes ready (or it wins the takeover).
14. `submit_wrapped_keys` upserts: any current member can overwrite an
    existing wrap for any current member, including with garbage. The server
    cannot verify the submitter actually holds the epoch key (that is the
    point of E2EE). This is a griefing/DoS surface, not a confidentiality
    break: a bad wrap fails to unwrap on the recipient, who should then ask
    for a re-wrap or trigger a fresh epoch rotation. If that risk is
    unacceptable, change the conflict action to `do nothing` (add-missing
    only) — but then repairing a genuinely bad wrap requires a new epoch.
    Spec said upsert, so upsert is what is implemented; flagged here.
15. Length caps are guesses about the frontend's encodings:
    `public_key` 20..500 chars (base64url SPKI for P-256 is ~124 chars; JWK
    JSON is ~200), `wrapped_key` 20..8192 chars (ECIES JSON with ephemeral
    key + IV + ciphertext is a few hundred). If the frontend encoding exceeds
    these, registration/publish fails with `INVALID_PUBLIC_KEY` or silently
    drops oversized wraps in publish/submit (own-wrap check raises
    `OWN_WRAP_REQUIRED`). Confirm encodings before applying.
16. `p_wraps` is capped at 10,000 entries and epoch at ~1,000,001 purely as
    abuse/overflow guards; real rooms are far below both.

## Grants / RLS

17. Part 05 grants EXECUTE on the seven new RPCs to `anon` and
    `authenticated` and revokes it from `public`. **Anon execute follows the
    existing app pattern** (anon key, no Supabase Auth; membership check
    inside each SECURITY DEFINER function is the auth). Anyone with the anon
    key can call these functions, but without a member's `session_id` every
    call raises `NOT_A_MEMBER`/`SESSION_REQUIRED`. This is exactly as strong
    — and only as strong — as the existing RPC surface.
18. The three tables get RLS enabled, zero policies, and all table grants
    revoked from `public`, `anon`, `authenticated`. Direct PostgREST access
    is therefore denied; only the SECURITY DEFINER RPCs (running as the
    function owner) and `service_role` can touch the data. RLS is never
    disabled anywhere in this slice.
19. Function owner is assumed to be a role that can read/write the new tables
    and read `rooms`/`room_members` (in Supabase SQL editor that is normally
    `postgres`). If the parts are run as a lesser role, SECURITY DEFINER
    functions inherit that role's limits and may fail at runtime.
20. Supabase default privileges may auto-grant table access to
    `anon`/`authenticated`/`service_role` on newly created public tables.
    Part 05's revokes remove the anon/authenticated/public parts;
    `service_role` keeps access (it bypasses RLS anyway) which the Edge
    Function relies on for `room_members`/`rooms` reads. `verify_all.sql`
    checks the end state.
21. Idempotency: `create table if not exists` means re-running Part 01 over
    pre-existing tables with a different shape silently keeps the old shape.
    The parts are safe to re-run over *this* slice's own output, not a
    migration tool for divergent schemas.

## expires_at semantics

22. `rooms.expires_at` semantics are inferred, not confirmed: probably room
    lifetime, extended by `extend_room_session`, enforced by
    `cleanup_expired_rooms()`. The SQL RPCs deliberately do **not** check
    `expires_at` (only `closed`), because if expiry is soft (grace period,
    cleanup lag, session vs room expiry) hard-blocking key operations could
    break live rooms. The Edge Function **does** refuse TURN credentials for
    a room whose `expires_at` is in the past (403), on the reasoning that
    issuing relay credentials for a dead room only wastes quota. If
    `expires_at` turns out to mean something else (e.g. password expiry),
    remove that check from the Edge Function. NULL `expires_at` is treated as
    "does not expire" in both places.
23. Read RPCs (`get_room_key_directory`, `get_my_wrapped_keys`,
    `get_key_epoch_state`) require membership but not an open room, so a
    member can still fetch keys/state while a room is closing. Write RPCs
    (`register_member_key`, `claim_key_epoch`, `publish_key_epoch`,
    `submit_wrapped_keys`) require `closed = false`. If membership rows are
    deleted when a room closes, the read RPCs raise `NOT_A_MEMBER` anyway;
    which behaviour the live `close_room` has is unknown.

## Edge Function assumptions

24. PostgREST is reachable at `${SUPABASE_URL}/rest/v1/` and the service role
    key can select from `room_members` and `rooms` (RLS bypass). The function
    runs two separate selects instead of an embedded join, so it does not
    assume a FK from `room_members.room_id` to `rooms.id` exists in
    PostgREST's schema cache.
25. `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` may be auto-injected by
    Supabase; `METERED_TURN_USERNAME` / `METERED_TURN_CREDENTIAL` /
    `ALLOWED_ORIGINS` must be set as secrets. Values come from the Metered
    dashboard credential labelled Cloak — never from this repo.
26. The Metered hostnames/ports in the returned `iceServers` are the
    standard Metered relay endpoints given in the task spec; they were not
    verified against the live Metered account. Confirm against the dashboard
    snippet for the Cloak credential before shipping calls.
27. Rate limiting is in-memory per instance (20/min/session_id): resets on
    cold start, does not aggregate across instances. Abuse control, not a
    hard guarantee — see the function README.

## Error codes the frontend can rely on

`SESSION_REQUIRED`, `ROOM_NOT_FOUND`, `ROOM_CLOSED`, `NOT_A_MEMBER`,
`INVALID_PUBLIC_KEY`, `INVALID_EPOCH`, `INVALID_WRAPS`, `EPOCH_NOT_FOUND`,
`EPOCH_ALREADY_READY`, `EPOCH_NOT_READY`, `NOT_EPOCH_CLAIMER`,
`OWN_WRAP_REQUIRED`. These follow the existing style (`ROOM_NOT_FOUND`,
`WRONG_PASSWORD`, `BANNED`, ...) of raising bare uppercase codes that the
frontend maps to UI text.
