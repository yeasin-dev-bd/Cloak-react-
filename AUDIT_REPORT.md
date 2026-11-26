# Cloak audit and repair notes — 2026-11-26

## UI constraint

No visual components, CSS, colors, spacing, layout, or screen design were intentionally changed.

## Frontend repairs

- Replaced direct `messages` table reads/inserts with the existing secured RPCs `get_room_messages` and `send_message`.
- Replaced direct `room_members` reads with `get_room_members`; participant rendering now uses `member_ref` and `is_me`, not raw session IDs.
- Fixed the ban call to pass `p_target_ref`, matching the live `ban_member` signature.
- Switched room polling to `poll_room`, including its explicit `banned` status, rather than treating every non-resume result as a closed room.
- Added a server-message cursor and in-flight guard to avoid repeatedly downloading the full message history.
- Removed the plaintext password broadcast. The live database already restricts password rotation to rooms with only the creator present, so sharing the password over Realtime was unnecessary.
- Encryption now fails closed: if a key or Web Crypto is unavailable, plaintext is never sent as a fallback.
- A protected room with a missing local key now asks the member to re-enter the password instead of silently deriving the wrong key.
- Close/leave operations no longer clear local room state when the server RPC fails.
- Added Realtime/timer cleanup when the room provider unmounts and removed the non-cryptographic `Math.random()` session-ID fallback.
- Added `.env` exclusions to `.gitignore`. The private `.env` file is intentionally not included in this archive; configure from `.env.example`.

## Live Supabase changes and verification

- Project: Cloak-SG.
- Added migration `20261126131804_enforce_room_password_on_rejoin_20261126`.
- `join_room` now validates the room password for returning members as well as first-time members. Previously, an existing member could submit a wrong password and derive an unusable local encryption key.
- Ran a rollback-only database test covering wrong-password rejection for an existing member, successful password rejoin, member lookup, secure message send/read RPCs, and ban polling. The test passed and its test room was rolled back.
- The database has RLS enabled on all five public tables and currently has no table policies. That is consistent with the intended RPC-only access model: the app must use the security-definer RPCs, not direct table SELECT/INSERT.
- Supabase Security Advisor still reports public execution of 14 `SECURITY DEFINER` functions. The reviewed room RPCs are intentionally callable by anonymous clients and perform room/member/creator checks. This warning should not be “fixed” by revoking anonymous access without replacing the anonymous-room API.

## Remaining risks / not claimed as fixed

- `preview_room` and `join_room` do not currently implement IP-based attempt throttling. The six-character room code is a bearer credential; a production-grade attempt limit should be enforced at an edge/API layer. The project currently has no Edge Functions.
- The current client-side key derivation is not strong end-to-end encryption against a database compromise for passwordless rooms: the room code is also stored in the database and is used as key material. Password-protected rooms add the user password, but weak passwords remain susceptible to offline guessing. A proper E2EE protocol needs a separate high-entropy room secret and a safe key-sharing design.
- Supabase reports `pg_net` installed in the `public` schema. This is a configuration warning; it was not moved because changing extension placement without auditing dependent objects could break database functions.
- Realtime Postgres Changes are not relied upon for protected table reads because the tables have no RLS policies. The app now uses RPC polling for messages, members, and room status; typing remains a Realtime broadcast.
- A full Vite production build could not be run because `npm install` timed out in this environment. All 27 JavaScript/JSX source files passed TypeScript's syntax/transpile parser, but this is not a substitute for `npm run build` and device testing.
