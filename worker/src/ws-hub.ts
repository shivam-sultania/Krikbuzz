// G1: one of HUB_COUNT WebSocket hub instances. Each holds a share of the fans' connections, subscribes to the match's
// Redis channel while it has clients, and fans every published message out to them. Catch-up comes from the MatchRoom.
import { DurableObject } from "cloudflare:workers";
import { RedisConnection, matchChannel } from "./redis";

export const HUB_COUNT = 2;
const CHECK_MS = 30_000; // how often a hub with clients checks its Redis subscription
const CHANNEL_PREFIX = matchChannel("");
const MAX_RETRY_MS = 60_000;
const FAIL_COOLDOWN_MS = 30_000; // after a failed connect, new fans go straight to the match room for this long

/** seq of a ball message, read without parsing the whole JSON (quotes inside strings are escaped, so this is exact). */
const ballSeq = (text: string) => (text.startsWith('{"type":"ball"') ? Number(/"seq":(\d+)/.exec(text)?.[1] ?? NaN) : null);

export class WsHub extends DurableObject<Env> {
  private sub: RedisConnection | null = null;
  private opening: Promise<void> | null = null;
  private channels = new Set<string>();
  // Subscriptions in progress: fans connecting at the same moment wait for the same SUBSCRIBE.
  private subscribing = new Map<string, Promise<void>>();
  private retryMs = 2000;
  private failedUntil = 0;
  // Sockets still receiving their catch-up: live messages wait here so nothing is lost or reordered.
  private pending = new Map<WebSocket, string[]>();
  // Highest seq each socket has been sent; older or repeated balls from Redis are dropped.
  private sentSeq = new Map<WebSocket, number>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  /** The hub's name ("hub-0", "hub-1"), saved on first use so it survives restarts. */
  private async hubName(fromHeader?: string | null): Promise<string> {
    if (fromHeader) {
      await this.ctx.storage.put("name", fromHeader);
      return fromHeader;
    }
    return (await this.ctx.storage.get<string>("name")) ?? "hub";
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const matchId = url.searchParams.get("matchId") ?? "";
    const since = Number(url.searchParams.get("since") ?? NaN);
    const hub = await this.hubName(request.headers.get("X-Hub"));
    const room = this.env.MATCH_ROOM.get(this.env.MATCH_ROOM.idFromName(matchId));

    try {
      if (!this.env.REDIS_URL) throw new Error("Redis is not configured");
      if (Date.now() < this.failedUntil) throw new Error("Redis unreachable (cooling down)");
      await this.ensureSubscribed([matchId]);
    } catch (err) {
      // Redis is down: serve this fan straight from the match room (single hub) rather than failing.
      const reason = err instanceof Error ? err.message : String(err);
      if (Date.now() >= this.failedUntil) this.failedUntil = Date.now() + FAIL_COOLDOWN_MS;
      console.warn("hub subscribe failed, falling back to the match room", reason);
      const res = await room.fetch(request);
      return new Response(res.body, { status: res.status, webSocket: res.webSocket, headers: { "X-Hub-Fallback": reason.slice(0, 200) } });
    }

    // Accept first and hold live messages for this socket, then send the catch-up, then release what was held.
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server, [matchId]);
    this.pending.set(server, []);
    let lastSeq: number;
    try {
      const snap = await room.catchUp(Number.isFinite(since) ? since : Infinity);
      for (const b of snap.balls) server.send(b);
      lastSeq = snap.lastSeq;
      server.send(JSON.stringify({ type: "synced", lastSeq, hub }));
    } catch (err) {
      this.pending.delete(server);
      server.close(1011, "catch-up failed");
      throw err;
    }
    this.sentSeq.set(server, lastSeq);
    for (const text of this.pending.get(server) ?? []) this.deliver(server, text, ballSeq(text));
    this.pending.delete(server);

    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + CHECK_MS);
    return new Response(null, { status: 101, webSocket: client });
  }

  private deliver(ws: WebSocket, text: string, seq: number | null) {
    if (seq !== null) {
      if (seq <= (this.sentSeq.get(ws) ?? -1)) return;
      this.sentSeq.set(ws, seq);
    }
    try { ws.send(text); } catch { /* closing */ }
  }

  /** Opens the Redis subscriber if needed and subscribes (confirmed) to the given matches' channels. */
  private async ensureSubscribed(matchIds: string[]) {
    if (this.opening) await this.opening.catch(() => {});
    if (!this.sub || this.sub.closed) {
      this.channels.clear();
      this.subscribing.clear();
      const token = {};
      this.subToken = token;
      this.opening = RedisConnection.open(this.env.REDIS_URL!, (reply) => { if (this.subToken === token) this.onRedis(reply); })
        .then((c) => { this.sub = c; });
      try { await this.opening; } finally { this.opening = null; }
    }
    const sub = this.sub!;
    await Promise.all(matchIds.map(matchChannel).filter((c) => !this.channels.has(c)).map((c) => {
      let p = this.subscribing.get(c);
      if (!p) {
        p = sub.subscribe([c]).then(() => { this.channels.add(c); }).finally(() => this.subscribing.delete(c));
        this.subscribing.set(c, p);
      }
      return p;
    }));
    this.retryMs = 2000;
  }
  private subToken: object | null = null;

  private onRedis(reply: unknown) {
    if (reply instanceof Error) {
      this.sub = null; // the alarm (or the next client) reconnects
      return;
    }
    if (!Array.isArray(reply) || reply[0] !== "message") return;
    const matchId = String(reply[1]).slice(CHANNEL_PREFIX.length);
    const text = String(reply[2]);
    const seq = ballSeq(text);
    for (const ws of this.ctx.getWebSockets(matchId)) {
      const held = this.pending.get(ws);
      if (held) held.push(text);
      else this.deliver(ws, text, seq);
    }
  }

  /** While clients are connected: keep the subscription alive (backing off while Redis is down). With none: disconnect. */
  async alarm() {
    const sockets = this.ctx.getWebSockets();
    if (!sockets.length) {
      this.sub?.close();
      this.sub = null;
      return;
    }
    const matchIds = [...new Set(sockets.flatMap((ws) => this.ctx.getTags(ws)))];
    try {
      await this.ensureSubscribed(matchIds);
    } catch (err) {
      console.warn("hub resubscribe failed", err instanceof Error ? err.message : err);
      this.retryMs = Math.min(this.retryMs * 2, MAX_RETRY_MS);
    }
    await this.ctx.storage.setAlarm(Date.now() + (this.sub ? CHECK_MS : this.retryMs));
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (message === "ping") ws.send("pong");
  }

  async webSocketClose(ws: WebSocket, code: number) {
    try { ws.close(code, "closing"); } catch { /* already closed */ }
    this.sentSeq.delete(ws);
    this.pending.delete(ws);
    if (this.ctx.getWebSockets().filter((s) => s !== ws).length === 0) {
      this.sub?.close();
      this.sub = null;
    }
  }
}
