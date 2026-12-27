// Worker entry: /api/* and /ws are handled here; everything else is the static frontend.
import type { FanSeason, PointsTally, User } from "../../shared/live";
import { login, signup, userFromRequest } from "./auth";
import { freshUser, listUsers, setRole } from "./admin";
import type { Result } from "./match-room";
import { db } from "./db";
import { calendarMonth, homeMatches } from "./calendar";
import { syncFixtures } from "./fixtures";
import { historicalMatch, listLeagues, liveMatchesOf, seasonDetail, seasonMatches, seasonStats, teamSeason } from "./history";

export { MatchRoom } from "./match-room";
export { WsHub } from "./ws-hub";
import { HUB_COUNT } from "./ws-hub";

// Live matches served by a MatchRoom; historical matches come later.
const LIVE_MATCHES = new Set(["demo"]);

function corsHeaders(env: Env, req: Request): Record<string, string> {
  const origin = req.headers.get("Origin");
  const allowed = (env.CORS_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });

async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const room = (env: Env, id: string) => env.MATCH_ROOM.get(env.MATCH_ROOM.idFromName(id));

function fromResult<T>(r: Result<T>, okStatus = 200) {
  return r.ok ? json(r.data, okStatus) : json({ error: r.error }, r.status);
}

async function handleApi(req: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  const path = url.pathname.replace(/\/+$/, "");
  const method = req.method;

  if (path === "/api/health" && method === "GET") return json({ status: "ok" });

  if ((path === "/api/auth/signup" || path === "/api/auth/login") && method === "POST") {
    const body = await readJson(req);
    if (!body) return json({ error: "Body must be a JSON object" }, 400);
    const r = path.endsWith("signup") ? await signup(env, ctx, body) : await login(env, ctx, body);
    return json(r.body, r.status);
  }

  if (path === "/api/auth/me" && method === "GET") {
    const user = await freshUser(env, ctx, req);
    return user ? json({ user }) : json({ error: "Not signed in" }, 401);
  }

  // Admin: user list and role changes. The role is checked in the database, not the (possibly older) token.
  if (path === "/api/admin/users" || path.startsWith("/api/admin/users/")) {
    const actor = await freshUser(env, ctx, req);
    if (!actor) return json({ error: "Sign in required" }, 401);
    if (actor.role !== "admin") return json({ error: "Admins only" }, 403);
    const sql = db(env);
    try {
      if (path === "/api/admin/users" && method === "GET") {
        const page = Math.max(1, Math.floor(Number(url.searchParams.get("page") ?? 1)) || 1);
        return json(await listUsers(sql, (url.searchParams.get("q") ?? "").trim().slice(0, 100), page));
      }
      const roleRoute = /^\/api\/admin\/users\/([^/]+)\/role$/.exec(path);
      if (roleRoute && method === "POST") {
        const body = (await readJson(req)) ?? {};
        const r = await setRole(sql, actor, roleRoute[1], body.role);
        return json(r.body, r.status);
      }
      return json({ error: "Not found" }, 404);
    } finally {
      ctx.waitUntil(sql.end({ timeout: 5 }));
    }
  }

  const me = /^\/api\/seasons\/([\w-]+)\/me$/.exec(path);
  if (me && method === "GET") {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: "Sign in required" }, 401);
    return json(await fanSeason(env, me[1], user.id));
  }

  if (path === "/api/admin/fixtures/sync" && method === "POST") {
    const user = await freshUser(env, ctx, req);
    if (!user) return json({ error: "Sign in required" }, 401);
    if (user.role !== "admin") return json({ error: "Admins only" }, 403);
    const sql = db(env);
    try {
      return json({ synced: await syncFixtures(env, sql) });
    } finally {
      ctx.waitUntil(sql.end({ timeout: 5 }));
    }
  }

  if (method === "GET" && (path === "/api/leagues" || path === "/api/home" || path === "/api/calendar" || path.startsWith("/api/seasons/") || path.startsWith("/api/history/"))) {
    return historyRoute(path, url.searchParams, env, ctx);
  }

  if (path === "/api/matches" && method === "GET") return json({ matches: await liveStates(env) });
  // Bonus: wicket alerts. The public VAPID key lets browsers subscribe; subscriptions are per device, no sign-in needed.
  if (path === "/api/push/key" && method === "GET") return json({ publicKey: env.VAPID_PUBLIC_KEY || null });

  const m = /^\/api\/matches\/([^/]+)(?:\/([a-z]+))?$/.exec(path);
  if (!m) return json({ error: "Not found" }, 404);
  const [, matchId, action] = m;
  if (!LIVE_MATCHES.has(matchId)) return json({ error: "Match not found" }, 404);
  const stub = room(env, matchId);

  // Public reads.
  if (method === "GET") {
    if (!action) return json(await stub.getState());
    if (action === "balls") {
      const since = Number(url.searchParams.get("since") ?? 0);
      if (!Number.isFinite(since)) return json({ error: "since must be a number" }, 400);
      return new Response(await stub.getBallsJson(since), { headers: { "Content-Type": "application/json" } });
    }
    if (action === "leaderboard") return json({ leaderboard: await stub.leaderboard() });
    if (action === "summaries") return json({ summaries: await stub.getSummaries() });
    if (action === "chat") return json({ messages: await stub.getChat(Number(url.searchParams.get("limit") ?? 50)) });
  }

  if (method === "POST" && action === "push") {
    const body = (await readJson(req)) ?? {};
    return fromResult(await stub.setPush(body.subscription, body.enabled !== false));
  }

  // Everything else needs a signed-in user.
  if (method === "GET" && action === "predictions") {
    const user = await userFromRequest(env, req);
    if (!user) return json({ error: "Sign in required" }, 401);
    return json({ predictions: await stub.myPredictions(user.id) });
  }
  if (method !== "POST" || !action) return json({ error: "Not found" }, 404);
  const user: User | null = await userFromRequest(env, req);
  if (!user) return json({ error: "Sign in required" }, 401);
  const body = (await readJson(req)) ?? {};

  switch (action) {
    case "predictions":
      return fromResult(await stub.predict(user, body), 201);
    case "chat":
      return fromResult(await stub.chat(user, body.text), 201);
    case "ask":
      return fromResult(await stub.ask(user, body.question));
    case "simulate":
      if ((await freshUser(env, ctx, req))?.role !== "admin") return json({ error: "Admins only" }, 403);
      return json({ balls: await stub.simulate(Number(body.count ?? 1)) });
    default:
      return json({ error: "Not found" }, 404);
  }
}

// A fan's prediction points across a season's live matches, ranked against every fan who scored in them.
async function fanSeason(env: Env, seasonId: string, userId: string): Promise<FanSeason> {
  const parts = await Promise.all(liveMatchesOf(seasonId).map((id) => room(env, id).fanGames(userId)));
  const games = parts.flatMap((p) => p.games).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0) || b.game - a.game);
  const totals = new Map<string, number>();
  for (const t of parts.flatMap((p) => p.totals)) totals.set(t.userId, (totals.get(t.userId) ?? 0) + t.points);
  const mine = totals.get(userId);
  const tally: PointsTally = {
    points: 0, predictions: 0, pending: 0, exact: 0, close: 0, missed: 0,
    rank: mine === undefined ? null : 1 + [...totals.values()].filter((p) => p > mine).length,
    players: totals.size,
  };
  for (const g of games) {
    for (const k of ["points", "predictions", "pending", "exact", "close", "missed"] as const) tally[k] += g[k];
  }
  return { seasonId, ...tally, games };
}

const liveStates = (env: Env) => Promise.all([...LIVE_MATCHES].map((id) => room(env, id).getState()));

// Historical data never changes (except a season in progress), so responses are cached in memory and by browsers.
const historyCache = new Map<string, { body: string; expires: number }>();
const HISTORY_TTL_MS = 10 * 60_000;

async function historyRoute(path: string, params: URLSearchParams, env: Env, ctx: ExecutionContext): Promise<Response> {
  // Home and calendar include fixtures and live matches, so they're kept for 5 minutes instead of 10.
  const short = path === "/api/home" || path === "/api/calendar";
  const ttl = short ? 5 * 60_000 : HISTORY_TTL_MS;
  const cacheHeaders = { "Cache-Control": `public, max-age=${ttl / 1000}` };
  const key = path === "/api/calendar" ? `${path}?month=${params.get("month")}&league=${params.get("league") ?? ""}` : path;
  const hit = historyCache.get(key);
  if (hit && hit.expires > Date.now()) {
    return new Response(hit.body, { headers: { "Content-Type": "application/json", ...cacheHeaders } });
  }

  const sql = db(env);
  let data: unknown;
  try {
    let m: RegExpExecArray | null;
    if (path === "/api/leagues") data = { leagues: await listLeagues(sql) };
    else if (path === "/api/home") data = await homeMatches(sql, await liveStates(env));
    else if (path === "/api/calendar") {
      const month = params.get("month") ?? "";
      const league = params.get("league");
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return json({ error: "month must look like 2026-05" }, 400);
      if (league !== null && !/^[\w-]+$/.test(league)) return json({ error: "Unknown league" }, 400);
      data = await calendarMonth(sql, month, league, await liveStates(env));
    }
    else if ((m = /^\/api\/seasons\/([\w-]+)$/.exec(path))) data = await seasonDetail(sql, m[1]);
    else if ((m = /^\/api\/seasons\/([\w-]+)\/matches$/.exec(path))) data = { matches: await seasonMatches(sql, m[1]) };
    else if ((m = /^\/api\/seasons\/([\w-]+)\/stats$/.exec(path))) data = await seasonStats(sql, m[1]);
    else if ((m = /^\/api\/seasons\/([\w-]+)\/teams\/(\d+)$/.exec(path))) data = await teamSeason(sql, m[1], Number(m[2]));
    else if ((m = /^\/api\/history\/matches\/(\d+)$/.exec(path))) data = await historicalMatch(sql, m[1]);
    else return json({ error: "Not found" }, 404);
  } finally {
    ctx.waitUntil(sql.end({ timeout: 5 }));
  }
  if (data === null) return json({ error: "Not found" }, 404);

  const body = JSON.stringify(data);
  if (historyCache.size > 200) historyCache.clear();
  historyCache.set(key, { body, expires: Date.now() + ttl });
  return new Response(body, { headers: { "Content-Type": "application/json", ...cacheHeaders } });
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const cors = corsHeaders(env, req);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    if (url.pathname === "/ws") {
      const matchId = url.searchParams.get("matchId") ?? "";
      if (!LIVE_MATCHES.has(matchId)) return json({ error: "Match not found" }, 404);
      if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket") return json({ error: "Expected a WebSocket upgrade" }, 426);
      if (!env.REDIS_URL) return room(env, matchId).fetch(req);
      // G1: spread connections randomly over the hub instances (?hub=N picks one, for testing).
      const pick = Number(url.searchParams.get("hub"));
      const n = url.searchParams.has("hub") && Number.isInteger(pick) && pick >= 0 && pick < HUB_COUNT ? pick : Math.floor(Math.random() * HUB_COUNT);
      const name = `hub-${n}`;
      const hubReq = new Request(req, { headers: new Headers(req.headers) });
      hubReq.headers.set("X-Hub", name);
      // ".sin" objects were created in Singapore, which reaches the Mumbai Redis (a Hong Kong-placed hub could not).
      return env.WS_HUB.get(env.WS_HUB.idFromName(`${name}.sin`), { locationHint: "apac" }).fetch(hubReq);
    }

    if (url.pathname.startsWith("/api/")) {
      let res: Response;
      try {
        res = await handleApi(req, env, ctx, url);
      } catch (err) {
        console.error(err);
        res = json({ error: "Something went wrong" }, 500);
      }
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    }

    return env.ASSETS.fetch(req);
  },

  // Every minute: keep the demo simulator's alarm scheduled. Every 3 hours: refresh upcoming fixtures.
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(room(env, "demo").ensureRunning());
    const at = new Date(event.scheduledTime);
    if (at.getUTCMinutes() === 0 && at.getUTCHours() % 3 === 0) {
      const sql = db(env);
      ctx.waitUntil(syncFixtures(env, sql).catch((err) => console.error(err)).finally(() => sql.end({ timeout: 5 })));
    }
  },
} satisfies ExportedHandler<Env>;
