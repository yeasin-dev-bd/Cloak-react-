# turn-credentials Edge Function

Returns Metered TURN/STUN `iceServers` for Cloak group audio calls, but only
to a caller who proves current room membership. It never returns credentials
to anonymous callers who merely know the function URL.

## Request

`POST` with JSON body:

```json
{ "room_id": "<uuid>", "session_id": "<caller's session id>" }
```

Responses:

- `200 { "iceServers": [...] }` — caller is a current member of an open,
  unexpired room.
- `400 { "error": "bad_request" }` — malformed body, room_id not a UUID, or
  session_id missing/too short.
- `403 { "error": "forbidden" }` — not a member, room missing, room closed,
  or room expired.
- `405 { "error": "method_not_allowed" }` — anything other than POST/OPTIONS.
- `429 { "error": "rate_limited" }` — more than 20 requests/minute for the
  same session_id (in-memory, per function instance; see abuse note).
- `500 { "error": "internal_error" }` — missing env secrets or the
  membership lookup failed. Deliberately generic; check function logs.

The frontend invokes it with the Supabase anon key (e.g.
`supabase.functions.invoke('turn-credentials', { body: { room_id, session_id } })`).
Membership (`room_id` + `session_id` against `room_members`, checked
server-side with the service role) is the authorization — the app has no
Supabase Auth users, so there is no user JWT to verify.

## Deploy

```bash
supabase functions deploy turn-credentials --no-verify-jwt
```

`--no-verify-jwt` is required because callers only hold the anon key; the
membership check inside the function is the auth gate. Do not deploy without
the secrets below set, or every request returns 500.

## Secrets to set (names only)

```bash
supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... METERED_TURN_USERNAME=... METERED_TURN_CREDENTIAL=... ALLOWED_ORIGINS=https://cloak2.vercel.app,http://localhost:5173
```

- `SUPABASE_URL` — project URL (Supabase dashboard → Project Settings → API).
  Note: Supabase usually injects `SUPABASE_URL` and
  `SUPABASE_SERVICE_ROLE_KEY` into Edge Functions automatically; setting them
  explicitly is harmless and makes local `supabase functions serve` work.
- `SUPABASE_SERVICE_ROLE_KEY` — service role key, same dashboard page.
  Server-side only; never ship it to the frontend.
- `METERED_TURN_USERNAME` / `METERED_TURN_CREDENTIAL` — username and
  credential of the TURN credential labelled **Cloak** in the Metered
  dashboard (the separate "creeka" Metered workspace, not AZ Chat's).
  Copy the values from the dashboard at deploy time; never commit them.
- `ALLOWED_ORIGINS` — optional comma-separated CORS allowlist. Defaults to
  `https://cloak2.vercel.app,http://localhost:5173` when unset. Add the real
  production/preview origins here if they change; origins not in the list get
  no CORS headers and browsers will block the response.

## Abuse / quota note

- The Metered credential is static and shared: anyone who obtains the
  returned username/credential can use the TURN relay until it is rotated in
  the Metered dashboard. The membership check + rate limit only control who
  can *fetch* it through this function; a legitimate member can still copy it
  out of their browser. Treat it as a low-value, rotatable secret, not a
  per-user credential.
- Current Metered plan for Cloak is the TURN trial: 500 MB/month. Relayed
  group audio can burn that quickly; watch usage in the Metered dashboard and
  rotate/upgrade before relying on calls in production.
- The 20/min rate limit is in-memory per function instance, so it resets on
  cold starts and does not aggregate across instances. It stops casual
  hammering, not a distributed attack. If abuse appears, move the limit into
  Postgres (or put a gateway in front) and rotate the Metered credential.
- `session_id` is a bearer secret equivalent to room membership; it is sent
  in the POST body over HTTPS and is never logged by this function. Keep it
  that way — do not add request-body logging.
