const DEFAULT_ALLOWED_ORIGINS =
  "https://cloak2.vercel.app,http://localhost:5173";
const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = 60_000;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const hits = new Map<string, number[]>();

function allowedOrigins(): string[] {
  const raw = Deno.env.get("ALLOWED_ORIGINS") ?? DEFAULT_ALLOWED_ORIGINS;
  return raw.split(",").map((o) => o.trim()).filter(Boolean);
}

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin");
  if (!origin || !allowedOrigins().includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "authorization, apikey, content-type, x-client-info",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

function json(
  req: Request,
  status: number,
  body: unknown,
  extra: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...corsHeaders(req),
      ...extra,
    },
  });
}

function rateLimited(sessionId: string): boolean {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  if (hits.size > 10_000) {
    for (const [key, times] of hits) {
      const kept = times.filter((t) => t > cutoff);
      if (kept.length === 0) hits.delete(key);
      else hits.set(key, kept);
    }
  }
  const times = (hits.get(sessionId) ?? []).filter((t) => t > cutoff);
  if (times.length >= RATE_LIMIT_MAX) {
    hits.set(sessionId, times);
    return true;
  }
  times.push(now);
  hits.set(sessionId, times);
  return false;
}

async function postgrestSelect(
  baseUrl: string,
  serviceRoleKey: string,
  path: string,
): Promise<unknown[] | null> {
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/rest/v1/${path}`, {
      headers: {
        "apikey": serviceRoleKey,
        "Authorization": `Bearer ${serviceRoleKey}`,
        "Accept": "application/json",
      },
    });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  try {
    const data = await res.json();
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    const headers = corsHeaders(req);
    if (!headers["Access-Control-Allow-Origin"]) {
      return new Response(null, { status: 403 });
    }
    return new Response(null, { status: 204, headers });
  }
  if (req.method !== "POST") {
    return json(req, 405, { error: "method_not_allowed" });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const turnUsername = Deno.env.get("METERED_TURN_USERNAME");
  const turnCredential = Deno.env.get("METERED_TURN_CREDENTIAL");
  if (!supabaseUrl || !serviceRoleKey || !turnUsername || !turnCredential) {
    return json(req, 500, { error: "internal_error" });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(req, 400, { error: "bad_request" });
  }
  const roomId = (body as Record<string, unknown> | null)?.room_id;
  const sessionId = (body as Record<string, unknown> | null)?.session_id;
  if (
    typeof roomId !== "string" || !UUID_RE.test(roomId) ||
    typeof sessionId !== "string" ||
    sessionId.trim().length < 16 || sessionId.length > 200
  ) {
    return json(req, 400, { error: "bad_request" });
  }

  if (rateLimited(sessionId)) {
    return json(req, 429, { error: "rate_limited" }, {
      "Retry-After": "60",
    });
  }

  const baseUrl = supabaseUrl.replace(/\/+$/, "");
  const [members, rooms] = await Promise.all([
    postgrestSelect(
      baseUrl,
      serviceRoleKey,
      `room_members?room_id=eq.${roomId}&session_id=eq.${
        encodeURIComponent(sessionId)
      }&select=room_id&limit=1`,
    ),
    postgrestSelect(
      baseUrl,
      serviceRoleKey,
      `rooms?id=eq.${roomId}&select=closed,expires_at&limit=1`,
    ),
  ]);

  if (members === null || rooms === null) {
    return json(req, 500, { error: "internal_error" });
  }
  if (members.length === 0 || rooms.length === 0) {
    return json(req, 403, { error: "forbidden" });
  }

  const room = rooms[0] as { closed?: unknown; expires_at?: unknown };
  if (room.closed === true) {
    return json(req, 403, { error: "forbidden" });
  }
  if (typeof room.expires_at === "string" && room.expires_at) {
    const expiresAt = Date.parse(room.expires_at);
    if (!Number.isNaN(expiresAt) && expiresAt <= Date.now()) {
      return json(req, 403, { error: "forbidden" });
    }
  }

  return json(req, 200, {
    iceServers: [
      { urls: "stun:stun.relay.metered.ca:80" },
      {
        urls: [
          "turn:global.relay.metered.ca:80",
          "turn:global.relay.metered.ca:80?transport=tcp",
          "turn:global.relay.metered.ca:443",
          "turns:global.relay.metered.ca:443?transport=tcp",
        ],
        username: turnUsername,
        credential: turnCredential,
      },
    ],
  });
});
