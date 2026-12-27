# Architecture

Everything runs on one Cloudflare Worker (free plan) on one origin: the static frontend, the REST API and the
WebSocket endpoint. Live state lives in Durable Objects; global data lives in Supabase Postgres.

## Diagram

```mermaid
flowchart LR
  subgraph Browser
    UI["Next.js static app<br/>(scoreboard, overs, predict, chat, ask, history)"]
  end

  subgraph CF["Cloudflare Worker (one origin)"]
    W["Worker<br/>/api/* · /ws · static assets"]
    MR["MatchRoom Durable Object<br/>simulator (alarm every 2.5 s)<br/>SQLite: balls, predictions, chat, overs,<br/>summaries, AI caches"]
    H0["WsHub hub-0<br/>Durable Object"]
    H1["WsHub hub-1<br/>Durable Object"]
  end

  R[("Redis Cloud<br/>pub/sub channel<br/>krikbuzz:match:demo")]
  PG[("Supabase Postgres<br/>users, Cricsheet history,<br/>fixtures, player photos")]
  G["Gemini API<br/>commentary · ask ·<br/>moderation · summaries"]
  SM["Sportmonks<br/>fixtures (cron, 3 h)"]
  PS["Browser push service<br/>(FCM, Mozilla, Apple)"]
  SW["Service worker<br/>offline cache · push"]

  UI -- "REST (Bearer JWT)" --> W
  UI -- "WebSocket ?since=seq" --> W
  W -- "RPC: predict, chat, ask, balls" --> MR
  W -- "upgrade (random hub)" --> H0 & H1
  H0 & H1 -- "catchUp(since)" --> MR
  MR -- "PUBLISH every message" --> R
  R -- "SUBSCRIBE" --> H0 & H1
  H0 & H1 -- "fan-out" --> UI
  MR -- "async, never blocks a ball" --> G
  W -- "SQL (transaction pooler)" --> PG
  W -- "cron" --> SM
  MR -- "Web Push on wicket" --> PS
  PS --> SW
  UI --- SW
```

Without `REDIS_URL`, `/ws` connects straight to the MatchRoom, which also fans out to its own sockets (one hub).

## Request flows

- **A ball.** The MatchRoom's alarm fires every 2.5 s. It builds the next delivery of the replayed final, assigns the
  next `seq`, stores it in SQLite, and broadcasts it (Redis publish → both hubs → every client). When an over ends it
  scores predictions and broadcasts `over_summary` and the leaderboard; when an innings ends it broadcasts the G2
  summary.
- **Connect / reconnect (M3).** The client sends `since=<last seq>`. The hub first makes sure its Redis subscription is
  confirmed, then accepts the socket and holds any live messages for it, asks the room for every ball after `since`,
  sends those balls and `synced`, and only then releases the held messages, dropping any ball at or below the catch-up
  point. So each client gets every ball exactly once, in order, with no gap, even when many reconnect at once
  (`npm run test:reconnect`). If Redis is down, the hub hands the fan to the MatchRoom directly.
- **Predict (M4).** The open over is the first one not yet started, so fans can pick for the whole current over. The
  room rejects picks for started overs (409) and duplicates (one row per fan per over).
- **Chat (M5).** Rate limit (5 per 10 s), word filter, then the Gemini verdict (422 with a reason), then broadcast.
- **AI commentary (M6a).** A ball never waits: if its AI line is cached it is sent with it, otherwise a plain line goes
  now and the AI line follows as `{type:"commentary", seq, text}` when ready. Each over's lines are requested in one call
  while the previous over is being bowled, and cached per source ball for every later replay.

- **Wicket alert (bonus).** On a wicket the room sends an encrypted Web Push (VAPID-signed, aes128gcm) to up to 40
  subscribed devices in the background; the service worker shows the notification. Dead subscriptions (404/410) are removed.
- **Offline (bonus).** The service worker serves pages and `/_next/static` assets, and keeps the last copy of public
  match data (`/api/matches`, history); offline, the match page renders from it and reconnects when the network returns.

## Data model

### Supabase Postgres (Drizzle, `src/db/schema.ts`; Row Level Security on every table)

| Table | Purpose |
|---|---|
| `users` | id, email, name, `password_hash` (bcrypt via pgcrypto), `role` (`fan`/`admin`) |
| `leagues`, `seasons`, `teams` | IPL, BBL, T20 World Cup, ODI World Cup; champion and runner-up per season |
| `matches` | One row per Cricsheet match: date, venue, teams, toss, result, stage/group, playoff flag, player of the match |
| `innings` | Per innings: batting/bowling team, runs, wickets, legal balls, target, super-over flag |
| `deliveries` | Every ball: over, batter, bowler, runs, extras, wicket |
| `batting`, `bowling` | Per-player innings figures (precomputed for fast season stats) |
| `players`, `match_players` | Cricsheet registry ids and squads; Commons photo URL and credit |
| `fixtures` | Upcoming matches from Sportmonks (next 60 days) |

Admin role changes write `users.role`; admin actions read the role from the database rather than the token.

### MatchRoom Durable Object (SQLite, one per live match)

| Table | Purpose |
|---|---|
| `meta` | Simulator position (`seq`, game, innings, ball) and daily AI budget counters |
| `balls` | `seq` (primary key), game, innings, over, runs, wicket, full Ball JSON; the last 3,000 kept |
| `predictions` | (game, innings, over, user) primary key → one per fan per over; bucket and points |
| `overs` | Runs and wickets per finished over (for scoring and fans' history) |
| `games` | Each replayed game's number and start time |
| `chat` | Messages (last 500 kept) |
| `summaries` | G2 summaries per game and innings |
| `summary_cache`, `commentary_cache` | AI output per source innings / source ball, reused on every replay |
| `push_subs` | Wicket-alert subscriptions (endpoint and keys), newest 500 kept |

`seq` keeps increasing across replayed games; `game` numbers each replay, so predictions and points never mix games.

## Trade-offs

- **Durable Objects instead of a Node server.** A Durable Object is a single-threaded room with its own storage and
  alarms, which gives strict ball ordering, a simulator that never sleeps, and WebSocket hibernation, all on the free
  plan and on the same origin as the API. Cost: Cloudflare-specific code, and a 10 ms CPU limit per Worker request
  (so passwords are hashed inside Postgres, not in the Worker).
- **Redis hubs (G1) on top of a room that could fan out alone.** One Durable Object can serve the demo's traffic by
  itself; the two Redis-fed hubs show horizontal fan-out as the brief asks. The catch-up still comes from the room,
  which owns the data, so the hubs stay stateless. A hub keeps its Redis subscription open only while it has clients.
- **Replay instead of a live provider.** The contract needs an always-live match; replaying a real final gives real
  names and numbers 24/7 with no API limits. A Sportmonks adapter is in place for fixtures, and live matches can be
  added later behind the same MatchRoom interface.
- **Gemini free tier.** About 500 calls a day. We stay inside it by caching anything that repeats with the replay
  (commentary, summaries) and giving each feature a daily budget; every AI feature has a rule-based fallback, so a
  missing key or exhausted quota degrades quality, never availability.
- **JWT in localStorage.** Simple and fine for this project; an httpOnly cookie would be safer against injected scripts.
  There are no login-attempt limits or password resets yet.
- **History cut-off.** The archive stops on 30 May 2026 so it can't reveal the replayed final's result.

## Walkthrough questions

### How does a reconnecting fan get the balls they missed?

1. The client always knows the `seq` of the last ball it applied.
2. On reconnect it opens `/ws?matchId=demo&since=<that seq>`. It notices drops quickly: it closes the socket on the
   browser's `offline` event, and pings after 8 s of silence, giving up after 15 s, because half-open sockets never fire
   `close`.
3. The hub asks the MatchRoom for every ball with `seq > since` (from its SQLite `balls` table), accepts the socket and
   sends them in order, then `{type:"synced", lastSeq}`, all in one synchronous step, so no live ball can slip in between.
4. Live balls follow. If one was published during the hand-off, the client sees a gap in `seq` and fetches
   `/balls?since=` over HTTP. Anything at or below its last `seq` is dropped, so replays never duplicate.
5. The page then shows "You missed N balls: R runs, wickets …" and the over list fills in.

Tested by `npm run test:contract` (missed balls arrive exactly once, in order, before `synced` and live balls) and in
the browser with DevTools offline mode.

### How do you stop the AI from inventing stats?

- **It only sees our data.** Every prompt carries a text summary built from the stored balls bowled so far
  (`matchContext()`): scores, batting and bowling figures, wickets, runs per over. Nothing else about the match is
  given, and the model is told not to use outside knowledge. That matters here because the model may know the real
  final's result.
- **Untrusted input stays data.** The fan's question goes inside `<question>` tags with an instruction to treat it only
  as a question. Off-topic or rule-breaking requests make the model return `onTopic:false`, which we turn into a fixed
  refusal instead of using its text. Tested with "who will win?" and "ignore previous instructions…".
- **Every number is checked.** `ungroundedNumbers()` lists any number in an Ask answer or innings summary that does not
  appear in the data the model was given (or the fan's question). If there is one, the AI text is discarded and the
  rule-based answer is used. The data includes run rates and the required rate, so the model never needs to calculate.
  Unit-tested with a stubbed Gemini reply that invents a number.
- **Structured output, checked.** Replies are JSON (`{onTopic, answer}`, `{summary, highlights[3]}`,
  `{lines[]}` with one line per ball); anything malformed is thrown away.
- **Deterministic fallback.** If the AI fails, times out, is off-topic-confused or out of quota, `ask.ts` answers from
  computed stats only, and says "I can't answer that from this match's data" for anything it can't compute.
- **Commentary is per ball** and is generated from that delivery's facts (bowler, batter, runs, extras, dismissal),
  never later ones.

### What breaks first at 100,000 fans?

In order, on the current setup:

1. **The free plan's request quotas, within minutes.** Workers and Durable Objects each allow 100,000 requests a day.
   100,000 WebSocket connects alone use that up, and each reconnect costs another. The fix is the paid plan
   ($5/month): requests are then cheap, and outgoing WebSocket messages are free.
2. **One hub per 50,000 sockets.** Each fan-out is one `send` per socket from a single-threaded object, so 50,000
   sockets × a ball every 2.5 s (plus chat) is roughly 20,000+ sends a second per hub. The hub count is a constant
   (`HUB_COUNT`): raise it to around 20–50 so each hub serves 2,000–5,000 fans. Redis pub/sub handles that easily,
   since each hub is one subscriber.
3. **The MatchRoom on writes, not reads.** Chat at that scale (thousands of messages a second) and predictions at the
   start of every over would queue on one object. We'd shard chat into rooms per hub and batch prediction writes; ball
   production itself stays tiny.
4. **The AI quota.** Ask and moderation are per request; at this scale they need the paid Gemini tier, or cheaper
   models, plus caching of common questions ("who is the top scorer?") for a few seconds per ball. Commentary and
   summaries are already shared by everyone and don't grow with fans.
5. **Supabase connections** only matter for history pages and logins. History responses are cached, so the next step
   would be putting them behind the CDN.
