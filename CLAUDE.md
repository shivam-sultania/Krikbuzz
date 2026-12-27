@AGENTS.md

# Krikbuzz Live

Live cricket score site for a competition: ball-by-ball scoreboard, per-over predictions, fan chat, "Ask the match",
and (later) historical match browsing. Personal, non-commercial project; hosting must stay free.
The competition's API contract and requirements (M1–M7, G1–G2) are the spec: don't change endpoint paths or shapes.

## Stack
- One Cloudflare Worker (free plan) serves everything from one origin:
  - static frontend: Next.js 16 static export (`output: "export"`, built to `out/`), Tailwind v4, shadcn/ui
  - `/api/*` and `/ws`: `worker/src/index.ts`
  - one Durable Object per match (`MatchRoom`, `worker/src/match-room.ts`): WebSocket hub, ball simulator, and per-match
    storage (balls, predictions, chat) in its built-in SQLite
- Supabase Postgres (Mumbai) via Drizzle for global data (`src/db/schema.ts`): users now, historical Cricsheet data later
- `shared/`: types and stats used by both the Worker and the frontend

## Decisions
- No Vercel: its functions can't hold WebSockets or run the always-on simulator, and the contract needs `/api` and `/ws` on one origin.
- Demo match `demo`: the MatchRoom replays the IPL 2026 final from Cricsheet (`worker/src/sim/ipl-finals.json`,
  built by `npm run sim:data`), one ball every 2.5 s via Durable Object alarms, looping forever. History stops before it
  (`CUTOFF_DATE` in the import script, `DEMO_SEASON` in `worker/src/history.ts`) so nothing spoils the replay or predictions;
  the IPL 2026 season page links to the live final. Never show a finished replay's result on the live page. A cron trigger
  re-arms the alarm if it's ever missing. `seq` keeps increasing across games; `game` numbers each replayed game.
- Catch-up: clients connect to `/ws?matchId=&since=<last seq>`; the room sends every missed ball in order, then a
  `{type:"synced"}` message, then live messages. The frontend loads the current game's balls over HTTP once, then appends
  WebSocket balls in memory; on reconnect it shows a "you missed N balls" summary and the over list fills in.
  The client drops the socket on the browser's `offline` event (reconnects on `online`) and pings after 8 s of silence,
  dropping it after 15 s (half-open sockets never close); the room answers pings via `setWebSocketAutoResponse` (no request cost).
- Predictions: `over` is 0-based (over 12 = balls 12.1–12.6). An over locks when its first ball is bowled; scored when it
  ends (10 exact bucket, 3 adjacent). The open over is the first one not yet started, so fans predict it for the whole
  current over; a `next_over` message goes out whenever it changes (an over starts, a game begins). During a game's last
  over the open over is the next replay's first, and `predict` stores `{innings, over}` against that game when it matches.
- Fan points per season: `LIVE_MATCH_SEASONS` (`worker/src/history.ts`) maps each live match to a season. `GET /api/seasons/:id/me`
  (signed in, not cached) asks each of that season's MatchRooms for `fanGames` (stored predictions plus the `games` and `overs`
  tables) and ranks the fan by season total. The season page shows a "My points" tab when the season has live matches.
- Admin: `/admin` page and `worker/src/admin.ts` (`GET /api/admin/users?q=&page=`, `POST /api/admin/users/:id/role`).
  Admin checks use `freshUser()` (role read from the database), since tokens last 7 days; `/api/auth/me` too, and the
  frontend refreshes the user from it on load. No self role changes; at least one admin always remains.
- Build: `npm run build` = `next build` + `scripts/flatten-segments.mjs` (the export writes segment prefetch files as
  `__next.<seg>/<file>.txt` but the router requests `__next.<seg>.<file>.txt`; without it every prefetch 404s).
  React Compiler is NOT enabled: memoise callbacks passed into effects (e.g. `useCallback`).
- Auth: our own `users` table (RLS on, so Supabase's public API can't read it). Passwords hashed in Postgres with
  `extensions.crypt(..., gen_salt('bf', 8))` to keep Worker CPU under the free plan's 10 ms. HS256 JWTs signed with
  `JWT_SECRET`. Emails in `ADMIN_EMAILS` get the admin role at sign-up.
- G1 scaling: with `REDIS_URL` set, `/ws` goes to one of 2 `WsHub` Durable Objects (`worker/src/ws-hub.ts`, random, or
  `?hub=0|1`). The MatchRoom publishes every message to Redis channel `krikbuzz:match:<id>`; each hub subscribes while it has
  clients and fans out. Catch-up comes from `MatchRoom.catchUp(since)`; `synced` carries the hub name ("Live via hub-0").
  Minimal Redis client over `cloudflare:sockets` in `worker/src/redis.ts`. Without `REDIS_URL`, `/ws` goes straight to the
  MatchRoom. Hub objects are named `hub-N.sin` (location hint apac): a hub Cloudflare placed in Hong Kong could not open TCP to the
  Mumbai Redis. A hub that cannot reach Redis serves fans from the MatchRoom (30 s cooldown, `X-Hub-Fallback` header says why). Redis Cloud free (no command limit; ~35k publishes/day). Local testing: `docker run -p 6379:6379 redis:7-alpine`
  and `npx wrangler dev --var REDIS_URL:redis://127.0.0.1:6379`.
- AI (`worker/src/ai.ts`): Gemini (`GEMINI_API_KEY`, model `GEMINI_MODEL` or `gemini-3.5-flash-lite` (free tier ~500/day)), JSON replies.
  The model only sees `matchContext()` (balls bowled so far) and is told never to use outside knowledge (it may know the real
  final's result). G2: when an innings ends the room broadcasts an `innings_summary` (2 sentences + 3 highlights), cached per
  source game since the replay repeats; `GET /api/matches/:id/summaries` returns the current game's. Ask: ≤200 chars, 5/min
  per user, 400 AI answers/day overall, off-topic → fixed refusal; any AI failure falls back to the rule-based `ask.ts`.
- Chat: 5 messages / 10 s per user (429); moderation (422): word filter, then Gemini verdict (`worker/src/moderation.ts`), filter only if the AI is unavailable.
- AI commentary (M6a): balls go out at once; the AI line comes from `commentary_cache` (per source ball) or follows as a
  `{type:"commentary"}` message. One Gemini call per over, requested an over ahead. Daily Gemini budget per feature
  (`AI_BUDGET` in match-room.ts: ask 280, moderation 150, commentary 60, summary 10).
- "Ask the match" never invents numbers: AI answers come only from stored balls; `worker/src/ask.ts` is the rule-based fallback.
- Free-plan limits: Workers 100k requests/day and 10 ms CPU/request; Durable Objects 100k requests/day (each WebSocket
  connection = 1, incoming messages count 20:1, outgoing free; each simulator alarm = 1, about 35k/day).
- Historical data: Cricsheet (ODC-By, credit on the site), downloaded to `data/cricsheet/` (not in git). Planned subset:
  IPL, Big Bash League, men's T20 World Cup and ODI World Cup main events up to 30 May 2026 (2,503 matches), imported to Supabase by
  `npx tsx scripts/import-cricsheet.ts` (replaces the previous import). Cricsheet withholds all Afghanistan men's
  matches and has no matches abandoned without a ball, so pages show notes saying tables may be incomplete.
- Historical API (`worker/src/history.ts`): `/api/leagues`, `/api/seasons/:id[/matches|/stats|/teams/:teamId]`,
  `/api/history/matches/:id`; cached in Worker memory and by browsers for 10 min. `/api/home` and
  `/api/calendar?month=YYYY-MM[&league=]` (`worker/src/calendar.ts`) mix results, live matches and upcoming fixtures, cached 5 min.
- Pages: `/` (live hero, league cards, 2 results + live + 2 fixtures), `/calendar`, `/leagues`, `/seasons?league=ipl`,
  `/league?season=ipl-2024&tab=table` (Overview, Table, Matches, Stats, My points), `/team?season=ipl-2024&id=22`,
  `/match?id=<numeric Cricsheet id>` (non-numeric ids are live matches). The Matches tab draws the playoff bracket by
  tracing each team to its previous playoff match (handles IPL/BBL second chances) plus a results grid per standings group.
- Upcoming fixtures: Sportmonks `fixtures` for the next 60 days, upserted into the `fixtures` table by the cron every 3 hours
  (`worker/src/fixtures.ts`) or by an admin `POST /api/admin/fixtures/sync`. Only not-started (`NS`) fixtures are shown.
- Points tables: league-stage matches only (`is_playoff` false), 2 for a win (super-over winners included), 1 for no
  result. NRR: an all-out innings counts as the full quota (`overs_limit`, or revised `target_overs`); verified exact
  against the official IPL 2024 table. "All out" means 10 wickets (squads can list 12 with the impact player).
- Live provider for real matches (later): Sportmonks free plan (T20Is, BBL, CSA T20; 180 calls/hour per endpoint), behind a
  provider adapter. No commentary text; ball data from `fixtures`/`livescores` with `balls,batting,bowling,lineup` includes.
- Runtime DB connection uses Supabase's transaction pooler (port 6543, `prepare: false`, `max_pipeline: 1`: the pooler hangs
  when postgres.js pipelines parallel queries on one connection); migrations use `DATABASE_URL_DIRECT`.

- Bonus: wicket alerts are Web Push (`worker/src/webpush.ts`: VAPID + aes128gcm with WebCrypto; keys `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`),
  sent from the MatchRoom on each wicket to the newest 40 `push_subs` (free plan: 50 subrequests per invocation).
  `public/sw.js` shows them and caches pages, `/_next/static` and public match API responses for the offline scorecard
  (registered only in production builds). Voice Ask uses the browser's SpeechRecognition.

## Design ("floodlit stadium")
- Tokens in `src/app/globals.css`: paper background, `pitch` green, `night` panels, `leather` red only for live/wickets,
  `gold` for trophies and finals. Big Shoulders (`font-display`, `.font-score`) for h1s and score digits; Geist for text.
- Textures and motion are CSS utilities there: `.bg-stadium`, `.bg-crease`, `.card-lift`, `animate-rise` (stagger with
  `--i`), `animate-pop`, `animate-bump` (key the element by the value), `animate-burst`, `animate-draw`, `animate-glow`.
  All motion switches off under `prefers-reduced-motion`.
- Artwork is our own SVG in `src/components/brand.tsx` (ball logo, stumps, league crests; never real competition logos);
  team colour dots come from `src/lib/team-colors.ts`.
- Collectible player cards (`src/components/history/player-card.tsx`): Season Overview "Season stars" (gold for #1s),
  the team page "Key players" and squad grid (team-colour frame, `PlayerMiniCard`), and the match Summary "Match stars"
  (player of the match gold). Tables, scorecards and the live scoreboard stay plain.
- Player photos: Creative Commons images from Wikimedia Commons, found via Wikidata (ESPNcricinfo id from Cricsheet's
  `people.csv`) by `npx tsx scripts/player-photos.ts` into `players.photo_url/credit/page` (rerun after the Cricsheet import).
  Every photo shows its author and licence linked to the Commons page; players without one get a monogram.
- Calendar: floodlit month banner, chips with a league bar and team-colour underlines (winner bold), gold for knockouts, trophy for finals.

## Deployment
- Live: https://krikbuzz-live.shivam-krikbuzz.workers.dev Pushes to `main` deploy via GitHub Actions after CI passes
  (repo secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`); `npm run deploy` still works from a laptop. App secrets live in
  Cloudflare (`wrangler secret`), not `.env` or GitHub.
- On a home connection, 50 simultaneous new connections get delayed 1-9 s by the network (also for plain HTTP), so the
  reconnect burst test can show stalls at 50 clients; 15 clients pass every time.

## Local development
- Wrangler needs Node ≥ 22.19 (Node 24 is installed via nvm).
- Never run two `wrangler dev` on the same local state: both simulators write the demo room's SQLite (SQLITE_BUSY). A second
  copy needs its own `--persist-to <dir>` and port. Cron doesn't fire locally: sync fixtures with the admin endpoint.
- On Windows, `wrangler dev`'s watcher on `out/` can crash during `npm run build` (EPERM) and then serve stale assets:
  restart `npm run dev:worker` after rebuilding.
- `npm run dev:worker` (Worker on :8787, reads `.env`) and `npm run dev` (Next on :3000; `.env.development` points the
  frontend at :8787). Or `npm run build` and open :8787 to run the real single-origin setup.

## Commands
- `npm run dev` · `npm run dev:worker` · `npm run typecheck` (app + worker) · `npm run lint` · `npm run build` · `npm run deploy`
- `npm test` (Vitest unit tests in `worker/test`; `scripts/test.mjs` works around Vitest loading twice on Windows when the
  drive letter's case differs) · `npm run test:contract -- <url>` · `npm run test:load -- <url> 50 30`
- `npm run cf:types` (after changing `wrangler.jsonc` or env vars) · `npm run sim:data`
- `npm run db:generate` (after schema changes) · `npm run db:migrate` · `npm run db:studio`
