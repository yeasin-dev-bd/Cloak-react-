# Cloak v2.1.0 — Strong E2EE + Group Audio Call (local build report)

Status: **built and unit-tested locally only. NOT live-verified, NOT phone-verified.**
Nothing was deployed, committed, or changed on GitHub/Vercel/Supabase/Metered.

## ⚠️ Yeasin — run order (do this before any commit/deploy)

1. Open Supabase SQL Editor for the Cloak project.
2. Paste and run the **full** file: `supabase/FULL-SQL.sql` (all parts in order, one paste).
3. Then paste and run `supabase/sql_parts/verify_all.sql`.
4. Send back the RESULT lines from the verification (23 checks, all should be `ok = true`).
5. Only after that: deploy the Edge Function + set its secrets (below), then approve
   the commit of `cloak-react.zip` to `yeasin363317-tech/Cloak-react-` (main).
   That commit triggers the unzip workflow, which commits the extracted files,
   and Vercel then deploys production. Do not commit before the SQL is verified,
   or the live app will call RPCs that do not exist yet and messaging will wait
   on a room key that never arrives.

The numbered parts in `supabase/sql_parts/` (01→05) are the same SQL split up,
in case the full paste fails and it needs to run piece by piece. All SQL is
comment-free, copy-paste ready, and idempotent over its own output.

## What changed, file by file

Frontend (English UI, existing style preserved, no file sending added):

- `src/lib/crypto.js` — rewritten. Per-device ECDH P-256 identity keypair
  (private key in localStorage as JWK, same trust boundary as the existing
  session id). Random AES-GCM-256 room key per epoch, wrapped per member with
  ECIES (ephemeral ECDH + HKDF-SHA256 + AES-GCM). New message format
  `enc2:<epoch>:<key-fingerprint>:<payload>`. Legacy `enc1:` messages remain
  readable when the old derived/cached key is available; nothing new is ever
  written as enc1. Fails closed without Web Crypto.
- `src/context/RoomContext.jsx` — key sync engine: registers the device
  public key, fetches wrapped epoch keys, wraps the current epoch key for
  members who do not have it yet (joiner/repair path), claims+publishes
  epoch 1 in a fresh room, and rotates to a fresh epoch when a member leaves
  (detected via directory change) or is banned (forced). Exposes `keyStatus`
  (`pending|ready|unavailable`). Sending fails closed until the epoch key is
  held. Password is now access control only and no longer derives any key;
  password change/removal does not touch the room key.
- `src/screens/Chat.jsx` — group-call button in the header; banner while the
  room key is pending/unavailable.
- `src/components/GroupCall.jsx` (new) — call UI + wiring: Supabase Realtime
  broadcast signaling on `room-call-<room.id>`, ICE servers fetched from the
  `turn-credentials` Edge Function (STUN-only fallback with a visible note),
  participant list, mute, speaker toggle where `setSinkId` exists, leave.
  Detects an active call before joining (query/hello heartbeat, 15s expiry).
- `src/lib/callMesh.js` (new) — WebRTC mesh state machine, no React/Supabase
  imports. Ephemeral random peerId per join; **session_id is never broadcast**.
  Perfect negotiation, ICE queueing, ICE restart, dynamic join/leave, alone
  participant waits, Opus capped at 24 kbps (sender parameters + SDP
  `maxaveragebitrate`), direct-first ICE (`iceTransportPolicy: 'all'`).
  **No participant cap in code** — however many are in the room can join.
- `src/styles/global.css` — call panel styles appended; existing rules untouched.
- `package.json` — version 2.1.0, `npm test` script.

Backend (prepared only, not applied):

- `supabase/FULL-SQL.sql` — combined migration (parts 01–05 concatenated).
- `supabase/sql_parts/01..05` + `verify_all.sql` — tables
  `room_member_keys`, `room_key_epochs`, `room_wrapped_keys` (RLS enabled,
  zero policies, FK cascade from rooms), RPCs `register_member_key`,
  `get_room_key_directory`, `claim_key_epoch` (single-claimer arbitration,
  30s stale takeover), `publish_key_epoch`, `submit_wrapped_keys`,
  `get_my_wrapped_keys`, `get_key_epoch_state`; grants: no table access for
  anon/authenticated, execute granted to anon+authenticated (existing app
  pattern — membership check inside each RPC is the auth). All SECURITY
  DEFINER with pinned `search_path`. Directory never returns session_id;
  members are referenced by `md5(room_id||':'||session_id)`.
- `supabase/SQL-ASSUMPTIONS.md` — every schema assumption and uncertainty.
- `supabase/functions/turn-credentials/` — Deno Edge Function + README.

Tests (new): `tests/crypto.test.mjs`, `tests/call.test.mjs`.

## E2EE design notes and honest limits

- Server/DB stores only public keys, wrapped room keys, and `enc2:` ciphertext.
  A passive database leak cannot decrypt messages. The room code/password no
  longer helps decrypt anything.
- A joiner must wait until an online member wraps the current epoch key for
  them. If every existing member is offline, the joiner sees
  "Waiting for a member to share the room key…" and cannot send. This is the
  inherent cost of the server not holding the key.
- A joiner who receives the current epoch key can read that epoch's earlier
  history (preserves existing behaviour). Rotation happens on leave/ban, so a
  departed member cannot read messages sent after rotation; they keep whatever
  they already saw, and messages sent in the short window before rotation
  completes are still under the old epoch.
- Active-server MITM (substituting a public key in the directory) is not
  defended: there is no fingerprint verification UI yet. The key fingerprint
  in each message detects inconsistent epoch keys between members.
- A malicious member can grief wraps/claims (DoS, split views) but cannot read
  messages beyond their membership. `submit_wrapped_keys` upsert behaviour is
  flagged in SQL-ASSUMPTIONS.md.
- Mixed-version rooms: an old client in the same room cannot read `enc2:`
  messages, and the new client will not fall back to writing `enc1:`. Rooms
  are short-lived; expect old rooms to be effectively read-only legacy.
- Identity private key in localStorage: an XSS bug would expose it (same
  exposure class as the existing session id). IndexedDB non-extractable keys
  are a future hardening step.
- Browser support: ECDH P-256 + HKDF in Web Crypto — all modern Chrome/
  Firefox/Safari. Very old browsers fail closed with the unavailable banner.

## Group call notes and honest limits

- Mesh: every participant sends audio to every other participant.
  Practical comfort is roughly up to 6–8 people on phones; beyond that CPU,
  uplink, and TURN relay traffic grow quadratically and quality will degrade
  or fail. There is deliberately **no code cap** (Yeasin asked for however
  many are in the room) — whether to add a cap or move to an SFU later is
  Yeasin's decision, flagged here rather than silently imposed.
- TURN quota: Metered trial 500 MB/month on the creeka workspace. Relayed
  group audio at 24 kbps Opus is roughly 11 MB/hour per relayed stream leg;
  a relayed 4-person call can burn several legs at once. Direct connections
  use no quota. When quota ends, relaying stops until renewal (2027-01-09 for
  the current cycle) and calls degrade to direct-only; no bill.
- The Edge Function returns the static Metered credential to any verified
  room member; a member could extract and abuse it until it is rotated in
  the Metered dashboard. Per-session rate limit (20/min, per isolate) is a
  speed bump, not a guarantee. Dynamic expiring credentials via the Metered
  REST API are the future hardening step.
- Speaker toggle only where `HTMLMediaElement.setSinkId` exists (mainly
  desktop Chrome); hidden/disabled elsewhere. Autoplay restrictions are
  handled gracefully but a tap may be needed on some browsers.
- Call signaling is not E2EE-identity-bound: anyone who knows the room id and
  joins the broadcast channel could inject signaling. They still need the
  room code/password to be a member, and media itself is DTLS-SRTP encrypted
  between peers (TURN relays ciphertext).

## Edge Function deploy + secrets (after SQL verification)

From `supabase/functions/turn-credentials/README.md`:

- Deploy: `supabase functions deploy turn-credentials --no-verify-jwt`
  (membership check inside the function is the auth; the app invokes with the
  anon key). Or paste `index.ts` in the Supabase dashboard Edge Functions UI
  and turn JWT verification off for this function.
- Secrets to set (names only — values from the Metered dashboard credential
  labelled "Cloak" in the creeka workspace, never via chat):
  `METERED_TURN_USERNAME`, `METERED_TURN_CREDENTIAL`, optionally
  `ALLOWED_ORIGINS`. `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are
  provided by Supabase automatically.

## Schema assumptions (summary; full list in supabase/SQL-ASSUMPTIONS.md)

- `rooms.id` is a uuid PK; `room_members` has `joined_at` (directory ordering
  only — if absent, that RPC fails at runtime and needs a one-line fix).
- Existing `get_room_members.member_ref` derivation is unknown; the new
  directory defines its own md5 ref and the frontend uses only that.
- Anon EXECUTE on RPCs follows the existing app pattern.
- `expires_at` semantics unconfirmed: SQL ignores it; the Edge Function
  refuses TURN credentials after it. Remove that check if it means otherwise.
- Departed members' key/wrap rows are not cleaned up; they cascade away only
  when the room row is deleted. If rooms are only closed, never deleted, a
  periodic purge may be needed later.

## Tests and proof levels

- `npm test` — **25/25 pass** (9 crypto: wrap/unwrap, wrong identity,
  tampering, enc2 round-trip, waiting/wrong-fingerprint, rotation isolation,
  late joiner, legacy enc1 read, fail-closed; 16 call: Opus cap, discovery,
  offer/answer between two meshes, ICE queueing, mute, leave cleanup, peer
  expiry, heartbeat, mic denial).
- `npm run build` — passes (vite, 104 modules). Built with dummy env values.
- SQL — validated by the SQL slice on a throwaway local PostgreSQL 18.6 with
  stub tables: parts 01→05 apply + idempotent re-run, functional tests as
  role `anon`, negative tests, 10 parallel epoch claims → exactly 1 winner,
  `verify_all.sql` 23/23 ok, cascade cleanup verified. **Not run against the
  real Supabase project.**
- Edge Function — exercised under Node with stubbed Deno + mocked PostgREST
  (CORS, authz, rate limit, env-missing). **Not run under real Deno/Supabase.**
- NOT live-verified. NOT phone-verified. No real two-device call, no real
  Supabase RPC round-trip, no Metered relay proof for Cloak yet.

## Commit / deploy sequence and rollback

1. Yeasin runs `FULL-SQL.sql`, then `verify_all.sql`, sends RESULT lines.
2. Deploy `turn-credentials` Edge Function + set secrets (above).
3. Upload `cloak-react.zip` (top-level `cloak/` folder) to
   `yeasin363317-tech/Cloak-react-` main. `.github/workflows/unzip.yml`
   extracts it into the repo root, deletes the zip, and commits as
   github-actions[bot]; Vercel (project cloak-react-2uow) deploys main to
   cloak2.vercel.app.
4. Smoke test on two phones: create room, join, message both ways, leave +
   message again (rotation), group call with mute/leave, alone-in-call wait.
5. Rollback: revert the unzip commit on main (Vercel redeploys the previous
   version). The new SQL tables/RPCs are additive and harmless to the old
   frontend, so no SQL rollback is needed; leave them in place. Rotating the
   Metered "Cloak" credential disables relay if it is ever abused.

Zip: `~/workspace/cloak-work-output/cloak-react.zip` containing `cloak/`
(project root files, no `.env`, no `node_modules`, no `dist`, no secrets;
includes `supabase/` SQL + Edge Function + this report for reference).
