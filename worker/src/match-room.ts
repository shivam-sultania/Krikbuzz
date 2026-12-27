// One Durable Object per match: runs the ball simulator, stores balls/predictions/chat, and fans out over WebSockets.
import { DurableObject } from "cloudflare:workers";
import type {
  Ball, Bucket, ChatMessage, FanGame, GameInfo, InningsSummary, InningsSummaryMessage, LeaderboardEntry, MatchState, OverSummary, ServerMessage, User,
} from "../../shared/live";
import { BUCKETS } from "../../shared/live";
import { SIM_GAMES, bucketOf, buildBall, describeDelivery, emptyScore, pointsFor } from "./cricket";
import type { Score } from "../../shared/live";
import { MAX_QUESTION, askAi, commentaryLines, summarizeInnings } from "./ai";
import { RedisConnection, matchChannel } from "./redis";
import { sendPush, type PushSubscriptionJson } from "./webpush";
import { moderate } from "./moderation";

const TICK_MS = 2500; // the contract needs at least one ball every 3 s
const KEEP_BALLS = 3000;
const KEEP_CHAT = 500;
const CHAT_LIMIT = 5;
const CHAT_WINDOW_MS = 10_000;
const ASK_LIMIT = 5; // questions per user per minute
// Daily Gemini calls per feature, together under the free tier's ~500/day; past a limit that feature uses its fallback.
// Commentary and summaries are cached per source ball/innings (the replay repeats), so they only need calls once.
const AI_BUDGET = { ask: 280, moderation: 150, commentary: 60, summary: 10 } as const;
const MAX_PUSH_SUBS = 500;
const PUSH_PER_WICKET = 20; // with AI calls, stays under the Workers free plan's 50 outgoing requests per invocation
// Browser push services only, so the Worker never POSTs to arbitrary URLs.
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
const PUBLISH_QUEUE_MAX = 200; // messages waiting for Redis before the oldest are dropped

export type Result<T> = { ok: true; data: T } | { ok: false; status: number; error: string };
const fail = (status: number, error: string): Result<never> => ({ ok: false, status, error });

interface SimState {
  seq: number;
  gameIdx: number;
  gameNumber: number;
  gameFirstSeq: number;
  inningsIdx: number;
  ballIdx: number;
  scores: Score[];
  lastBowled: { game: number; innings: number; over: number } | null;
}

const overKey = (game: number, innings: number, over: number) => game * 1000 + innings * 100 + over;

export class MatchRoom extends DurableObject<Env> {
  private sql: SqlStorage;
  private state!: SimState;
  private matchId = "demo";
  private chatTimes = new Map<string, number[]>();
  private lastNextKey: number | null = null;
  private askTimes = new Map<string, number[]>();
  private pub: Promise<RedisConnection> | null = null;
  private pubChain: Promise<void> = Promise.resolve();
  // Commentary requests in flight (by "src:innings:over"), and sent balls still waiting for their AI line.
  private commentaryInFlight = new Set<string>();
  private commentaryWaiting = new Map<string, { seq: number; game: number }>();
  private commentaryRetryAt = new Map<string, number>();
  private publishQueued = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS balls (
          seq INTEGER PRIMARY KEY, game INTEGER NOT NULL, innings INTEGER NOT NULL, over INTEGER NOT NULL,
          runs INTEGER NOT NULL, wicket INTEGER NOT NULL, json TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS balls_over ON balls (game, innings, over);
        CREATE TABLE IF NOT EXISTS predictions (
          game INTEGER NOT NULL, innings INTEGER NOT NULL, over INTEGER NOT NULL,
          user_id TEXT NOT NULL, user_name TEXT NOT NULL, bucket TEXT NOT NULL, points INTEGER, created_at INTEGER NOT NULL,
          PRIMARY KEY (game, innings, over, user_id));
        CREATE TABLE IF NOT EXISTS chat (
          id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, user_name TEXT NOT NULL, text TEXT NOT NULL, ts INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS games (game INTEGER PRIMARY KEY, title TEXT NOT NULL, started_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS overs (
          game INTEGER NOT NULL, innings INTEGER NOT NULL, over INTEGER NOT NULL, runs INTEGER NOT NULL, wickets INTEGER NOT NULL,
          PRIMARY KEY (game, innings, over));
        CREATE TABLE IF NOT EXISTS summaries (game INTEGER NOT NULL, innings INTEGER NOT NULL, json TEXT NOT NULL, PRIMARY KEY (game, innings));
        -- AI summaries by source game: the replay repeats, so each innings is summarised once.
        CREATE TABLE IF NOT EXISTS summary_cache (src INTEGER NOT NULL, innings INTEGER NOT NULL, json TEXT NOT NULL, PRIMARY KEY (src, innings));
        CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS commentary_cache (src INTEGER NOT NULL, innings INTEGER NOT NULL, idx INTEGER NOT NULL, text TEXT NOT NULL, PRIMARY KEY (src, innings, idx));
      `);
      const row = this.sql.exec<{ v: string }>("SELECT v FROM meta WHERE k = 'sim'").toArray()[0];
      this.state = row
        ? JSON.parse(row.v)
        : { seq: 0, gameIdx: 0, gameNumber: 1, gameFirstSeq: 1, inningsIdx: 0, ballIdx: 0, scores: [], lastBowled: null };
      // If the simulator data changed and the saved position no longer exists, start a fresh game (seq keeps increasing).
      const g = SIM_GAMES[this.state.gameIdx];
      if (!g || !g.innings[this.state.inningsIdx]?.balls[this.state.ballIdx]) {
        Object.assign(this.state, {
          gameIdx: 0, gameNumber: this.state.gameNumber + 1, gameFirstSeq: this.state.seq + 1,
          inningsIdx: 0, ballIdx: 0, scores: [],
        });
        this.saveState();
      }
      this.recordGame();
      // Fill over results for overs bowled before the overs table existed (the last bowled over may be unfinished, so skip it).
      const lb = this.state.lastBowled ?? { game: 0, innings: 0, over: -1 };
      this.sql.exec(
        `INSERT OR IGNORE INTO overs (game, innings, over, runs, wickets)
         SELECT game, innings, over, SUM(runs), SUM(wicket) FROM balls
         WHERE NOT (game = ? AND innings = ? AND over = ?) GROUP BY game, innings, over`,
        lb.game, lb.innings, lb.over,
      );
      if ((await ctx.storage.getAlarm()) === null) await ctx.storage.setAlarm(Date.now() + TICK_MS);
    });
    // Heartbeat answered by the runtime without waking the room, so client pings cost no requests.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  // ---------- simulator ----------

  async alarm() {
    this.produceBall();
    await this.ctx.storage.setAlarm(Date.now() + TICK_MS);
  }

  /** Keeps the simulator alive; called by the cron trigger and on every request. */
  async ensureRunning() {
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + TICK_MS);
  }

  private gameInfo(): GameInfo {
    const g = SIM_GAMES[this.state.gameIdx];
    return {
      number: this.state.gameNumber, title: g.title, season: g.season, date: g.date, venue: g.venue, city: g.city,
      teams: g.teams, toss: g.toss, result: null, firstSeq: this.state.gameFirstSeq,
    };
  }

  private produceBall(): Ball {
    const st = this.state;
    const g = SIM_GAMES[st.gameIdx];
    const inn = g.innings[st.inningsIdx];
    const d = inn.balls[st.ballIdx];
    const inningsNo = st.inningsIdx + 1;
    const ball: Ball = {
      ...buildBall({
        matchId: this.matchId,
        game: st.gameNumber,
        innings: inningsNo,
        battingTeam: inn.team,
        bowlingTeam: g.teams.find((t) => t !== inn.team) ?? "",
        delivery: d,
        before: st.scores[st.inningsIdx] ?? emptyScore(),
        target: st.inningsIdx === 1 ? (st.scores[0]?.runs ?? 0) + 1 : null,
      }),
      seq: st.seq + 1,
      ts: Date.now(),
    };
    // AI commentary if it's ready; otherwise the plain line goes out now and the AI line follows as a "commentary" message.
    const src = st.gameIdx, innIdx = st.inningsIdx, idx = st.ballIdx;
    const line = this.sql.exec<{ text: string }>("SELECT text FROM commentary_cache WHERE src = ? AND innings = ? AND idx = ?", src, innIdx, idx).toArray()[0];
    if (line) Object.assign(ball, { commentary: line.text, aiCommentary: true });
    else {
      this.commentaryWaiting.set(`${src}:${innIdx}:${idx}`, { seq: ball.seq, game: ball.game });
      if (this.commentaryWaiting.size > 30) this.commentaryWaiting.delete(this.commentaryWaiting.keys().next().value!);
    }
    this.prefetchCommentary(src, innIdx, d.o);
    const nextOver = inn.balls.find((x) => x.o > d.o)?.o;
    if (nextOver !== undefined) this.prefetchCommentary(src, innIdx, nextOver);

    st.seq = ball.seq;
    st.scores[st.inningsIdx] = ball.score;
    st.lastBowled = { game: st.gameNumber, innings: inningsNo, over: d.o };
    st.ballIdx++;

    let overDone = false;
    let gameDone = false;
    let inningsDone = false;
    if (st.ballIdx >= inn.balls.length) {
      overDone = true;
      inningsDone = true;
      st.inningsIdx++;
      st.ballIdx = 0;
      gameDone = st.inningsIdx >= g.innings.length;
    } else if (inn.balls[st.ballIdx].o !== d.o) {
      overDone = true;
    }

    this.sql.exec(
      "INSERT INTO balls (seq, game, innings, over, runs, wicket, json) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ball.seq, ball.game, ball.innings, ball.over, ball.runs.total, ball.event === "wicket" ? 1 : 0, JSON.stringify(ball),
    );
    if (ball.seq % 500 === 0) this.sql.exec("DELETE FROM balls WHERE seq <= ?", ball.seq - KEEP_BALLS);
    this.broadcast(ball);

    if (ball.event === "wicket") this.notifyWicket(ball);
    if (overDone) this.finishOver(ball.game, ball.innings, ball.over);
    if (inningsDone) this.onInningsEnd(ball.game, inningsNo, st.gameIdx);
    if (gameDone) {
      // Overs that were never bowled (all out, chase completed) can't be scored: drop those picks.
      this.sql.exec("DELETE FROM predictions WHERE game = ? AND points IS NULL", st.gameNumber);
      st.gameIdx = (st.gameIdx + 1) % SIM_GAMES.length;
      st.gameNumber++;
      st.inningsIdx = 0;
      st.ballIdx = 0;
      st.scores = [];
      st.gameFirstSeq = st.seq + 1;
      this.recordGame();
      this.broadcast({ type: "game_start", game: this.gameInfo() });
    }
    // The open over moves on as soon as an over starts, so fans can predict the next one for the whole current over.
    const next = this.nextOver();
    const nextKey = next ? overKey(next.game, next.innings, next.over) : -1;
    if (nextKey !== this.lastNextKey) {
      this.lastNextKey = nextKey;
      this.broadcast({ type: "next_over", next });
    }
    this.saveState();
    return ball;
  }

  private finishOver(game: number, innings: number, over: number) {
    const row = this.sql
      .exec<{ runs: number; wickets: number }>(
        "SELECT COALESCE(SUM(runs), 0) AS runs, COALESCE(SUM(wicket), 0) AS wickets FROM balls WHERE game = ? AND innings = ? AND over = ?",
        game, innings, over,
      )
      .one();
    const bucket = bucketOf(row.runs);
    this.sql.exec(
      "INSERT OR REPLACE INTO overs (game, innings, over, runs, wickets) VALUES (?, ?, ?, ?, ?)",
      game, innings, over, row.runs, row.wickets,
    );
    for (const b of BUCKETS) {
      this.sql.exec(
        "UPDATE predictions SET points = ? WHERE game = ? AND innings = ? AND over = ? AND bucket = ?",
        pointsFor(b, bucket), game, innings, over, b,
      );
    }
    const summary: OverSummary = { type: "over_summary", game, innings, over, runs: row.runs, wickets: row.wickets, bucket, next: this.nextOver() };
    this.broadcast(summary);
    this.broadcast({ type: "leaderboard", entries: this.leaderboardEntries() });
  }

  /** Bonus: push notification to subscribed devices when a wicket falls (sent in the background). */
  private notifyWicket(ball: Ball) {
    if (!this.env.VAPID_PUBLIC_KEY || !this.env.VAPID_PRIVATE_KEY) return;
    const subs = this.sql
      .exec<{ endpoint: string; p256dh: string; auth: string }>("SELECT endpoint, p256dh, auth FROM push_subs ORDER BY RANDOM() LIMIT ?", PUSH_PER_WICKET)
      .toArray();
    if (!subs.length) return;
    const payload = {
      title: `WICKET! ${ball.battingTeam} ${ball.score.runs}/${ball.score.wickets}`,
      body: `${ball.wicket!.playerOut} ${ball.wicket!.kind}, b ${ball.bowler} · over ${ball.label}`,
      url: `/match?id=${this.matchId}`,
    };
    for (const s of subs) {
      sendPush(this.env, { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload)
        .then((status) => {
          if (status === 404 || status === 410) this.sql.exec("DELETE FROM push_subs WHERE endpoint = ?", s.endpoint);
          else if (status >= 400) console.warn("push rejected", status, new URL(s.endpoint).host);
        })
        .catch((err) => console.warn("push failed", err instanceof Error ? err.message : err));
    }
  }

  /** Saves (or removes) a device's wicket-alert subscription. */
  setPush(sub: unknown, enabled: boolean): Result<{ enabled: boolean }> {
    const s = sub as Partial<PushSubscriptionJson> | null;
    const endpoint = typeof s?.endpoint === "string" ? s.endpoint : "";
    let host = "";
    try { host = new URL(endpoint).hostname; } catch { /* invalid */ }
    if (!endpoint.startsWith("https://") || endpoint.length > 1000 || !PUSH_HOSTS.test(host)) return fail(400, "subscription.endpoint must be a browser push service URL");
    if (!enabled) {
      this.sql.exec("DELETE FROM push_subs WHERE endpoint = ?", endpoint);
      return { ok: true, data: { enabled: false } };
    }
    const { p256dh, auth } = s?.keys ?? {};
    if (typeof p256dh !== "string" || typeof auth !== "string" || p256dh.length > 200 || auth.length > 100) return fail(400, "subscription.keys are required");
    this.sql.exec("INSERT OR REPLACE INTO push_subs (endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?)", endpoint, p256dh, auth, Date.now());
    this.sql.exec("DELETE FROM push_subs WHERE endpoint NOT IN (SELECT endpoint FROM push_subs ORDER BY created_at DESC LIMIT ?)", MAX_PUSH_SUBS);
    return { ok: true, data: { enabled: true } };
  }

  /** Asks the AI for one over's commentary (one call per over, cached for every later replay). */
  private prefetchCommentary(src: number, innIdx: number, over: number) {
    const key = `${src}:${innIdx}:${over}`;
    if (this.commentaryInFlight.has(key) || (this.commentaryRetryAt.get(key) ?? 0) > Date.now()) return;
    const balls = SIM_GAMES[src].innings[innIdx].balls;
    const idxs = balls.flatMap((b, i) => (b.o === over ? [i] : []));
    const cached = this.sql.exec<{ n: number }>(
      `SELECT COUNT(*) AS n FROM commentary_cache WHERE src = ? AND innings = ? AND idx BETWEEN ? AND ?`, src, innIdx, idxs[0], idxs.at(-1)!,
    ).one().n;
    if (cached >= idxs.length || !this.takeAi("commentary")) return;

    let legal = 0;
    const facts = idxs.map((i) => {
      const b = balls[i];
      const extra = b.x?.wides || b.x?.noballs;
      if (!extra) legal++;
      return `${over}.${legal}: ${describeDelivery(b)}`;
    });
    this.commentaryInFlight.add(key);
    commentaryLines(this.env, facts)
      .then((lines) => {
        if (!lines) {
          this.commentaryRetryAt.set(key, Date.now() + 60_000); // don't retry this over on every ball
          return;
        }
        idxs.forEach((i, n) => {
          this.sql.exec("INSERT OR REPLACE INTO commentary_cache (src, innings, idx, text) VALUES (?, ?, ?, ?)", src, innIdx, i, lines[n]);
          const waiting = this.commentaryWaiting.get(`${src}:${innIdx}:${i}`);
          if (!waiting) return;
          this.commentaryWaiting.delete(`${src}:${innIdx}:${i}`);
          const row = this.sql.exec<{ json: string }>("SELECT json FROM balls WHERE seq = ?", waiting.seq).toArray()[0];
          if (row) this.sql.exec("UPDATE balls SET json = ? WHERE seq = ?", JSON.stringify({ ...JSON.parse(row.json), commentary: lines[n], aiCommentary: true }), waiting.seq);
          this.broadcast({ type: "commentary", seq: waiting.seq, game: waiting.game, text: lines[n] });
        });
      })
      .catch((err) => console.warn("commentary failed", err))
      .finally(() => this.commentaryInFlight.delete(key));
  }

  /** Spends one of today's Gemini calls for a feature; false when there's no key or the budget is used up. */
  private takeAi(kind: keyof typeof AI_BUDGET): boolean {
    if (!this.env.GEMINI_API_KEY) return false;
    const key = `ai:${kind}:${new Date().toISOString().slice(0, 10)}`;
    const used = Number(this.sql.exec<{ v: string }>("SELECT v FROM meta WHERE k = ?", key).toArray()[0]?.v ?? 0);
    if (used >= AI_BUDGET[kind]) return false;
    this.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", key, String(used + 1));
    return true;
  }

  /** G2: summary of the innings that just ended, from the cache or Gemini (without delaying the next ball). */
  private onInningsEnd(game: number, innings: number, src: number) {
    const cached = this.sql.exec<{ json: string }>("SELECT json FROM summary_cache WHERE src = ? AND innings = ?", src, innings).toArray()[0];
    if (cached) {
      this.saveSummary({ ...(JSON.parse(cached.json) as InningsSummaryMessage), game });
      return;
    }
    const balls = this.getGameBalls();
    const state = this.getState();
    summarizeInnings(this.env, balls, state, game, innings, this.takeAi("summary"))
      .then((msg) => {
        if (msg.source === "ai") this.sql.exec("INSERT OR REPLACE INTO summary_cache (src, innings, json) VALUES (?, ?, ?)", src, innings, JSON.stringify(msg));
        this.saveSummary(msg);
      })
      .catch((err) => console.warn("innings summary failed", err));
  }

  private saveSummary(msg: InningsSummaryMessage) {
    this.sql.exec("INSERT OR REPLACE INTO summaries (game, innings, json) VALUES (?, ?, ?)", msg.game, msg.innings, JSON.stringify(msg));
    this.sql.exec("DELETE FROM summaries WHERE game < ?", msg.game - 5);
    this.broadcast(msg);
  }

  /** Publishes to the match's Redis channel, in order; the WsHub instances fan it out to their clients. */
  private publish(text: string) {
    const url = this.env.REDIS_URL;
    if (!url) return;
    if (this.publishQueued >= PUBLISH_QUEUE_MAX) return; // Redis is stuck: drop rather than grow without limit
    this.publishQueued++;
    this.pubChain = this.pubChain.then(async () => {
      this.publishQueued--;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          if (!this.pub) this.pub = RedisConnection.open(url);
          const conn = await this.pub;
          if (conn.closed) throw new Error("closed");
          await conn.command(["PUBLISH", matchChannel(this.matchId), text]);
          return;
        } catch (err) {
          this.pub = null;
          if (attempt === 1) console.warn("Redis publish failed", err instanceof Error ? err.message : err);
        }
      }
    });
  }

  private saveState() {
    this.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('sim', ?)", JSON.stringify(this.state));
  }

  private recordGame() {
    this.sql.exec(
      "INSERT OR IGNORE INTO games (game, title, started_at) VALUES (?, ?, ?)",
      this.state.gameNumber, `${SIM_GAMES[this.state.gameIdx].title} replay`, Date.now(),
    );
  }

  // ---------- WebSocket hub ----------

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }
    const sinceParam = new URL(request.url).searchParams.get("since");
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);

    // Missed balls go out first, in order; nothing else can run in between, so live balls always follow them.
    if (sinceParam !== null) {
      const since = Number(sinceParam);
      if (Number.isFinite(since)) {
        for (const r of this.sql.exec<{ json: string }>("SELECT json FROM balls WHERE seq > ? ORDER BY seq", since)) {
          server.send(r.json);
        }
      }
    }
    server.send(JSON.stringify({ type: "synced", lastSeq: this.state.seq } satisfies ServerMessage));
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (message === "ping") ws.send("pong");
  }

  async webSocketClose(ws: WebSocket, code: number) {
    try { ws.close(code, "closing"); } catch { /* already closed */ }
  }

  private broadcast(msg: ServerMessage) {
    const text = JSON.stringify(msg);
    this.publish(text);
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.send(text); } catch { /* socket is closing */ }
    }
  }

  // ---------- RPC methods called by the Worker ----------

  getState(): MatchState {
    const g = SIM_GAMES[this.state.gameIdx];
    const innings: InningsSummary[] = this.state.scores.map((score, i) => ({ innings: i + 1, team: g.innings[i].team, score }));
    return {
      id: this.matchId,
      title: "Demo: IPL 2026 Final replay",
      status: "live",
      game: this.gameInfo(),
      innings,
      lastSeq: this.state.seq,
      nextOver: this.nextOver(),
    };
  }

  private nextOver(): MatchState["nextOver"] {
    const st = this.state;
    const g = SIM_GAMES[st.gameIdx];
    for (let i = st.inningsIdx; i < g.innings.length; i++) {
      const balls = g.innings[i].balls;
      for (let j = i === st.inningsIdx ? st.ballIdx : 0; j < balls.length; j++) {
        const candidate = { game: st.gameNumber, innings: i + 1, over: balls[j].o };
        if (!this.isStarted(candidate.game, candidate.innings, candidate.over)) return candidate;
      }
    }
    // During a game's last over, the next replay's first over is the one open.
    const following = SIM_GAMES[(st.gameIdx + 1) % SIM_GAMES.length];
    return { game: st.gameNumber + 1, innings: 1, over: following.innings[0].balls[0].o };
  }

  private isStarted(game: number, innings: number, over: number) {
    const lb = this.state.lastBowled;
    return lb !== null && overKey(game, innings, over) <= overKey(lb.game, lb.innings, lb.over);
  }

  /** `{"balls":[...]}` built from the stored JSON, so a big replay costs the Worker no parsing or re-encoding. */
  getBallsJson(since: number): string {
    const rows = this.sql.exec<{ json: string }>("SELECT json FROM balls WHERE seq > ? ORDER BY seq", since).toArray();
    return `{"balls":[${rows.map((r) => r.json).join(",")}]}`;
  }

  getBalls(since: number): Ball[] {
    return this.sql
      .exec<{ json: string }>("SELECT json FROM balls WHERE seq > ? ORDER BY seq", since)
      .toArray()
      .map((r) => JSON.parse(r.json));
  }

  predict(user: User, body: { innings?: unknown; over?: unknown; bucket?: unknown }): Result<{ game: number; innings: number; over: number; bucket: Bucket }> {
    const innings = Number(body.innings);
    const over = Number(body.over);
    const bucket = body.bucket as Bucket;
    if (!Number.isInteger(innings) || innings < 1 || innings > 2) return fail(400, "innings must be 1 or 2");
    if (!Number.isInteger(over) || over < 0 || over > 19) return fail(400, "over must be an integer from 0 to 19");
    if (!BUCKETS.includes(bucket)) return fail(400, `bucket must be one of ${BUCKETS.join(", ")}`);
    // The open over may belong to the next game (during the last over of this one).
    const open = this.nextOver();
    const game = open && open.innings === innings && open.over === over ? open.game : this.state.gameNumber;
    if (this.isStarted(game, innings, over)) return fail(409, "Predictions for this over are locked: it has already started");
    const res = this.sql.exec(
      "INSERT OR IGNORE INTO predictions (game, innings, over, user_id, user_name, bucket, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      game, innings, over, user.id, user.name, bucket, Date.now(),
    );
    if (res.rowsWritten === 0) return fail(409, "You have already predicted this over");
    return { ok: true, data: { game, innings, over, bucket } };
  }

  private leaderboardEntries(): LeaderboardEntry[] {
    return this.sql
      .exec<{ user_id: string; name: string; points: number; predictions: number; exact: number }>(
        `SELECT user_id, MAX(user_name) AS name, SUM(points) AS points, COUNT(*) AS predictions,
                SUM(CASE WHEN points = 10 THEN 1 ELSE 0 END) AS exact
         FROM predictions WHERE points IS NOT NULL
         GROUP BY user_id ORDER BY points DESC, exact DESC, predictions ASC LIMIT 50`,
      )
      .toArray()
      .map((r) => ({ userId: r.user_id, name: r.name, points: r.points, predictions: r.predictions, exact: r.exact }));
  }

  leaderboard(): LeaderboardEntry[] {
    return this.leaderboardEntries();
  }

  myPredictions(userId: string) {
    return this.sql
      .exec<{ game: number; innings: number; over: number; bucket: string; points: number | null }>(
        "SELECT game, innings, over, bucket, points FROM predictions WHERE user_id = ? AND game >= ? ORDER BY game, innings, over",
        userId, this.state.gameNumber,
      )
      .toArray();
  }

  /** One fan's points per game they predicted in, plus every fan's total here (the Worker ranks them across a season). */
  fanGames(userId: string): { games: FanGame[]; totals: { userId: string; points: number }[] } {
    const lines = this.sql
      .exec<{ game: number; innings: number; over: number; bucket: string; points: number | null; runs: number | null }>(
        `SELECT p.game, p.innings, p.over, p.bucket, p.points, o.runs
         FROM predictions p LEFT JOIN overs o ON o.game = p.game AND o.innings = p.innings AND o.over = p.over
         WHERE p.user_id = ? ORDER BY p.game DESC, p.innings, p.over`,
        userId,
      )
      .toArray();
    const ranks = new Map(
      this.sql
        .exec<{ game: number; rnk: number | null; players: number }>(
          `WITH scored AS (
             SELECT game, user_id, SUM(points) AS pts FROM predictions WHERE points IS NOT NULL GROUP BY game, user_id),
           ranked AS (
             SELECT game, user_id, RANK() OVER (PARTITION BY game ORDER BY pts DESC) AS rnk
             FROM scored)
           SELECT g.game, r.rnk, (SELECT COUNT(*) FROM scored s WHERE s.game = g.game) AS players
           FROM (SELECT DISTINCT game FROM predictions WHERE user_id = ?) g
           LEFT JOIN ranked r ON r.game = g.game AND r.user_id = ?`,
          userId, userId,
        )
        .toArray()
        .map((r) => [r.game, r] as const),
    );
    const titles = new Map(
      this.sql.exec<{ game: number; title: string; started_at: number }>("SELECT game, title, started_at FROM games").toArray().map((r) => [r.game, r] as const),
    );

    const games: FanGame[] = [];
    for (const l of lines) {
      let g = games.at(-1);
      if (!g || g.game !== l.game) {
        const info = titles.get(l.game);
        const rank = ranks.get(l.game);
        g = {
          matchId: this.matchId, game: l.game, title: info?.title ?? "Demo replay", startedAt: info?.started_at ?? null,
          live: l.game === this.state.gameNumber, overs: [],
          points: 0, predictions: 0, pending: 0, exact: 0, close: 0, missed: 0, rank: rank?.rnk ?? null, players: rank?.players ?? 0,
        };
        games.push(g);
      }
      g.overs.push({ innings: l.innings, over: l.over, bucket: l.bucket as Bucket, points: l.points, runs: l.runs });
      g.predictions++;
      if (l.points === null) g.pending++;
      else {
        g.points += l.points;
        if (l.points === 10) g.exact++;
        else if (l.points === 3) g.close++;
        else g.missed++;
      }
    }

    const totals = this.sql
      .exec<{ user_id: string; points: number }>("SELECT user_id, SUM(points) AS points FROM predictions WHERE points IS NOT NULL GROUP BY user_id")
      .toArray()
      .map((r) => ({ userId: r.user_id, points: r.points }));
    return { games, totals };
  }

  async chat(user: User, text: unknown): Promise<Result<ChatMessage>> {
    if (typeof text !== "string" || !text.trim()) return fail(400, "text is required");
    const clean = text.trim();
    if (clean.length > 280) return fail(400, "Messages can be at most 280 characters");

    const now = Date.now();
    const recent = (this.chatTimes.get(user.id) ?? []).filter((t) => now - t < CHAT_WINDOW_MS);
    if (recent.length >= CHAT_LIMIT) return fail(429, "Slow down: at most 5 messages every 10 seconds");
    recent.push(now);
    this.chatTimes.set(user.id, recent);

    const verdict = await moderate(this.env, clean, () => this.takeAi("moderation"));
    if (!verdict.allowed) return fail(422, verdict.reason);

    const row = this.sql
      .exec<{ id: number }>("INSERT INTO chat (user_id, user_name, text, ts) VALUES (?, ?, ?, ?) RETURNING id", user.id, user.name, clean, now)
      .one();
    if (row.id % 100 === 0) this.sql.exec("DELETE FROM chat WHERE id <= ?", row.id - KEEP_CHAT);
    const msg: ChatMessage = { type: "chat", id: row.id, userId: user.id, name: user.name, text: clean, ts: now };
    this.broadcast(msg);
    return { ok: true, data: msg };
  }

  getChat(limit: number): ChatMessage[] {
    return this.sql
      .exec<{ id: number; user_id: string; user_name: string; text: string; ts: number }>(
        "SELECT id, user_id, user_name, text, ts FROM chat ORDER BY id DESC LIMIT ?",
        Number.isFinite(limit) ? Math.min(Math.max(Math.floor(limit), 1), 100) : 50,
      )
      .toArray()
      .reverse()
      .map((r) => ({ type: "chat", id: r.id, userId: r.user_id, name: r.user_name, text: r.text, ts: r.ts }));
  }

  async ask(user: User, question: unknown): Promise<Result<{ answer: string; source: "ai" | "rules" }>> {
    if (typeof question !== "string" || !question.trim()) return fail(400, "question is required");
    if (question.length > MAX_QUESTION) return fail(400, `Questions can be at most ${MAX_QUESTION} characters`);
    const now = Date.now();
    const recent = (this.askTimes.get(user.id) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= ASK_LIMIT) return fail(429, "Slow down: at most 5 questions a minute");
    recent.push(now);
    this.askTimes.set(user.id, recent);

    const balls = this.getGameBalls();
    return { ok: true, data: await askAi(this.env, question, balls, this.getState(), balls.length > 0 && this.takeAi("ask")) };
  }

  /** Innings summaries for the current game (earlier games' would spoil the replay). */
  getSummaries(): InningsSummaryMessage[] {
    return this.sql
      .exec<{ json: string }>("SELECT json FROM summaries WHERE game = ? ORDER BY innings", this.state.gameNumber)
      .toArray()
      .map((r) => JSON.parse(r.json));
  }

  /** Catch-up for a WsHub client: missed balls (as sent on the wire) and the latest seq. */
  catchUp(since: number): { balls: string[]; lastSeq: number } {
    const balls = Number.isFinite(since)
      ? this.sql.exec<{ json: string }>("SELECT json FROM balls WHERE seq > ? ORDER BY seq", since).toArray().map((r) => r.json)
      : [];
    return { balls, lastSeq: this.state.seq };
  }

  private getGameBalls(): Ball[] {
    return this.sql
      .exec<{ json: string }>("SELECT json FROM balls WHERE game = ? ORDER BY seq", this.state.gameNumber)
      .toArray()
      .map((r) => JSON.parse(r.json));
  }

  /** Admin: bowl `count` balls immediately. */
  simulate(count: number): Ball[] {
    const n = Math.min(Math.max(Math.floor(count) || 1, 1), 60);
    return Array.from({ length: n }, () => this.produceBall());
  }
}
