// G1: one of HUB_COUNT WebSocket hub instances. Each holds a share of the fans' connections, subscribes to the match's
// Redis channel while it has clients, and fans every published message out to them. Catch-up comes from the MatchRoom.
import { DurableObject } from "cloudflare:workers";
import { RedisConnection, matchChannel } from "./redis";

export const HUB_COUNT = 2;
const CHECK_MS = 30_000; // how often a hub with clients checks its Redis subscription
const CHANNEL_PREFIX = matchChannel("");

export class WsHub extends DurableObject<Env> {
  private sub: RedisConnection | null = null;
  private opening: Promise<void> | null = null;
  private channels = new Set<string>();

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
    if (!this.env.REDIS_URL) return new Response("Redis is not configured", { status: 503 });

    try {
      await this.ensureSubscribed([matchId]);
    } catch (err) {
      console.warn("hub subscribe failed", err);
      return new Response("Live feed unavailable", { status: 503 });
    }
    // Snapshot first, then accept and send it with no await in between: anything published meanwhile shows up as a
    // seq gap, which the client fills over HTTP.
    const room = this.env.MATCH_ROOM.get(this.env.MATCH_ROOM.idFromName(matchId));
    const { balls, lastSeq } = await room.catchUp(Number.isFinite(since) ? since : Infinity);

    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server, [matchId]);
    for (const b of balls) server.send(b);
    server.send(JSON.stringify({ type: "synced", lastSeq, hub }));
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + CHECK_MS);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Opens the Redis subscriber if needed and subscribes to the given matches' channels. */
  private async ensureSubscribed(matchIds: string[]) {
    if (this.opening) await this.opening;
    if (!this.sub || this.sub.closed) {
      this.channels.clear();
      this.opening = RedisConnection.open(this.env.REDIS_URL!, (reply) => this.onRedis(reply)).then((c) => { this.sub = c; });
      try { await this.opening; } finally { this.opening = null; }
    }
    const fresh = matchIds.map(matchChannel).filter((c) => !this.channels.has(c));
    if (fresh.length) {
      await this.sub!.subscribe(fresh);
      for (const c of fresh) this.channels.add(c);
    }
  }

  private onRedis(reply: unknown) {
    if (reply instanceof Error) {
      this.sub = null; // the alarm (or the next client) reconnects
      return;
    }
    if (!Array.isArray(reply) || reply[0] !== "message") return;
    const matchId = String(reply[1]).slice(CHANNEL_PREFIX.length);
    const text = String(reply[2]);
    for (const ws of this.ctx.getWebSockets(matchId)) {
      try { ws.send(text); } catch { /* closing */ }
    }
  }

  /** While clients are connected: keep the subscription alive. With none left: disconnect from Redis. */
  async alarm() {
    const sockets = this.ctx.getWebSockets();
    if (!sockets.length) {
      this.sub?.close();
      this.sub = null;
      return;
    }
    const matchIds = [...new Set(sockets.flatMap((ws) => this.ctx.getTags(ws)))];
    try { await this.ensureSubscribed(matchIds); } catch (err) { console.warn("hub resubscribe failed", err); }
    await this.ctx.storage.setAlarm(Date.now() + (this.sub ? CHECK_MS : 2000));
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (message === "ping") ws.send("pong");
  }

  async webSocketClose(ws: WebSocket, code: number) {
    try { ws.close(code, "closing"); } catch { /* already closed */ }
    if (this.ctx.getWebSockets().length === 0) {
      this.sub?.close();
      this.sub = null;
    }
  }
}
