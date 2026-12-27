// Historical (Cricsheet) queries: leagues, season tables/matches/stats/teams, and full match scorecards.
import type postgres from "postgres";
import type { Ball, BallEvent } from "../../shared/live";
import type {
  BattingCardRow, BowlingCardRow, HistoricalMatch, InningsCard, InningsLine, League, MatchSummary, PlayerLine, PlayerPhoto, PlayerStats,
  SeasonDetail, SquadRow, StandingGroup, StandingRow, TeamInnings, TeamRef, TeamSeason, TeamStatsRow, TeamWin,
} from "../../shared/history";

type Sql = postgres.Sql;

// The demo replays this season's final live, so history stops before it.
export const DEMO_SEASON = "ipl-2026";

// Live matches (MatchRoom ids) and the season each belongs to; fans' prediction points count toward that season.
export const LIVE_MATCH_SEASONS: Record<string, string> = { demo: DEMO_SEASON };
export const liveMatchesOf = (seasonId: string) => Object.keys(LIVE_MATCH_SEASONS).filter((id) => LIVE_MATCH_SEASONS[id] === seasonId);

const oversOf = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;
const team = (id: number, name: string, shortName: string): TeamRef => ({ id, name, shortName });

/** Photos (Wikimedia Commons) for the given player ids, in one query. */
async function photosOf(sql: Sql, ids: string[]): Promise<Map<string, PlayerPhoto>> {
  if (!ids.length) return new Map();
  const rows = await sql<{ id: string; url: string; credit: string; page: string }[]>`
    SELECT id, photo_url AS url, photo_credit AS credit, photo_page AS page FROM players WHERE photo_url IS NOT NULL AND id IN ${sql([...new Set(ids)])}`;
  return new Map(rows.map((r) => [r.id, { url: r.url, credit: r.credit, page: r.page }]));
}

/** Sets `photo` on every player row in the lists (null when we have none). */
async function withPhotos(sql: Sql, ...lists: ({ playerId: string; photo?: PlayerPhoto | null } | null | undefined)[][]) {
  const rows = lists.flat().filter((r): r is { playerId: string; photo?: PlayerPhoto | null } => !!r);
  const photos = await photosOf(sql, rows.map((r) => r.playerId));
  for (const r of rows) r.photo = photos.get(r.playerId) ?? null;
}

// Minimum balls for strike-rate and economy leaderboards, per league.
const MIN_BALLS: Record<string, { sr: number; econ: number }> = {
  ipl: { sr: 100, econ: 120 }, bbl: { sr: 100, econ: 120 }, t20wc: { sr: 60, econ: 60 }, odiwc: { sr: 150, econ: 180 },
};
// Overs that make up the powerplay and the death overs, by format (0-based, inclusive).
const PHASES = { T20: { pp: [0, 5], death: [15, 19] }, ODI: { pp: [0, 9], death: [40, 49] } } as const;

function groupLabel(name: string): string {
  if (name === "League") return "Points table";
  if (/^[A-Z]$/.test(name)) return `Group ${name}`;
  if (/^\d+$/.test(name)) return `Super stage · Group ${name}`;
  return name;
}

// ---------- leagues ----------

export async function listLeagues(sql: Sql): Promise<League[]> {
  const leagues = await sql<{ id: string; name: string; short_name: string; format: "T20" | "ODI"; kind: "franchise" | "international" }[]>`
    SELECT id, name, short_name, format, kind FROM leagues ORDER BY sort_order`;
  const seasons = await sql<{
    id: string; league_id: string; label: string; year: number; start_date: string; end_date: string; matches: number; has_final: boolean;
    cid: number | null; cname: string | null; cshort: string | null; rid: number | null; rname: string | null; rshort: string | null;
  }[]>`
    SELECT s.id, s.league_id, s.label, s.year, s.start_date::text, s.end_date::text,
           c.id AS cid, c.name AS cname, c.short_name AS cshort, r.id AS rid, r.name AS rname, r.short_name AS rshort,
           (SELECT COUNT(*) FROM matches m WHERE m.season_id = s.id)::int AS matches,
           EXISTS (SELECT 1 FROM matches m WHERE m.season_id = s.id AND m.stage = 'Final') AS has_final
    FROM seasons s LEFT JOIN teams c ON c.id = s.champion_id LEFT JOIN teams r ON r.id = s.runner_up_id ORDER BY s.year DESC`;
  return leagues.map((l) => ({
    id: l.id, name: l.name, shortName: l.short_name, format: l.format, kind: l.kind,
    seasons: seasons.filter((s) => s.league_id === l.id).map((s) => ({
      id: s.id, label: s.label, year: s.year, inProgress: !s.has_final,
      champion: s.cid ? team(s.cid, s.cname!, s.cshort!) : null,
      runnerUp: s.rid ? team(s.rid, s.rname!, s.rshort!) : null,
      matches: s.matches, startDate: s.start_date, endDate: s.end_date,
    })),
  }));
}

// ---------- shared match summaries ----------

interface MatchRow {
  id: string; start_date: string; venue: string; city: string | null; winner_id: number | null; result_text: string;
  stage: string | null; group_name: string | null; match_number: number | null; is_playoff: boolean;
  t1: number; t1n: string; t1s: string; t2: number; t2n: string; t2s: string;
}

export async function matchSummaries(sql: Sql, where: { seasonId?: string; ids?: string[] }): Promise<MatchSummary[]> {
  const rows = await sql<MatchRow[]>`
    SELECT m.id, m.start_date::text, m.venue, m.city, m.winner_id, m.result_text, m.stage, m.group_name, m.match_number, m.is_playoff,
           a.id AS t1, a.name AS t1n, a.short_name AS t1s, b.id AS t2, b.name AS t2n, b.short_name AS t2s
    FROM matches m JOIN teams a ON a.id = m.team1_id JOIN teams b ON b.id = m.team2_id
    WHERE ${where.seasonId ? sql`m.season_id = ${where.seasonId}` : sql`m.id = ANY(${where.ids ?? []})`}
    ORDER BY m.start_date, m.match_number NULLS LAST, m.id`;
  if (!rows.length) return [];
  const inns = await sql<{ match_id: string; innings_no: number; tid: number; tname: string; tshort: string; runs: number; wickets: number; legal_balls: number; super_over: boolean }[]>`
    SELECT i.match_id, i.innings_no, t.id AS tid, t.name AS tname, t.short_name AS tshort, i.runs, i.wickets, i.legal_balls, i.super_over
    FROM innings i JOIN teams t ON t.id = i.batting_team_id
    WHERE i.match_id = ANY(${rows.map((r) => r.id)}) ORDER BY i.match_id, i.innings_no`;
  const byMatch = new Map<string, InningsLine[]>();
  for (const i of inns) {
    const list = byMatch.get(i.match_id) ?? [];
    list.push({ inningsNo: i.innings_no, team: team(i.tid, i.tname, i.tshort), runs: i.runs, wickets: i.wickets, overs: oversOf(i.legal_balls), superOver: i.super_over });
    byMatch.set(i.match_id, list);
  }
  return rows.map((r) => ({
    id: r.id, date: r.start_date, venue: r.venue, city: r.city, team1: team(r.t1, r.t1n, r.t1s), team2: team(r.t2, r.t2n, r.t2s),
    winnerId: r.winner_id, resultText: r.result_text, stage: r.stage, group: r.group_name, matchNumber: r.match_number,
    isPlayoff: r.is_playoff, innings: byMatch.get(r.id) ?? [],
  }));
}

export function seasonMatches(sql: Sql, seasonId: string) {
  return matchSummaries(sql, { seasonId });
}

// ---------- standings ----------

async function standings(sql: Sql, seasonId: string): Promise<StandingGroup[]> {
  const rows = await sql<{ grp: string; tid: number; tname: string; tshort: string; p: number; w: number; l: number; nr: number; pts: number; nrr: number | null }[]>`
    WITH m AS (SELECT * FROM matches WHERE season_id = ${seasonId} AND NOT is_playoff),
    sides AS (
      SELECT m.id, COALESCE(m.group_name, m.stage, 'League') AS grp, t.team_id, m.result, m.winner_id, m.overs_limit
      FROM m CROSS JOIN LATERAL (VALUES (m.team1_id), (m.team2_id)) AS t(team_id)
    ),
    nrr AS (
      SELECT s.id, s.team_id,
        SUM(CASE WHEN i.batting_team_id = s.team_id THEN i.runs END) AS rf,
        SUM(CASE WHEN i.batting_team_id = s.team_id THEN CASE WHEN i.all_out THEN COALESCE(i.target_overs, s.overs_limit) * 6 ELSE i.legal_balls END END) AS bf,
        SUM(CASE WHEN i.bowling_team_id = s.team_id THEN i.runs END) AS ra,
        SUM(CASE WHEN i.bowling_team_id = s.team_id THEN CASE WHEN i.all_out THEN COALESCE(i.target_overs, s.overs_limit) * 6 ELSE i.legal_balls END END) AS bb
      FROM sides s JOIN innings i ON i.match_id = s.id AND NOT i.super_over
      WHERE s.result <> 'no result'
      GROUP BY s.id, s.team_id
    )
    SELECT s.grp, t.id AS tid, t.name AS tname, t.short_name AS tshort, COUNT(*)::int AS p,
      COUNT(*) FILTER (WHERE s.winner_id = s.team_id)::int AS w,
      COUNT(*) FILTER (WHERE s.winner_id IS NOT NULL AND s.winner_id <> s.team_id)::int AS l,
      COUNT(*) FILTER (WHERE s.winner_id IS NULL)::int AS nr,
      (2 * COUNT(*) FILTER (WHERE s.winner_id = s.team_id) + COUNT(*) FILTER (WHERE s.winner_id IS NULL))::int AS pts,
      ROUND((SUM(n.rf)::numeric * 6 / NULLIF(SUM(n.bf), 0)) - (SUM(n.ra)::numeric * 6 / NULLIF(SUM(n.bb), 0)), 3)::float8 AS nrr
    FROM sides s JOIN teams t ON t.id = s.team_id LEFT JOIN nrr n ON n.id = s.id AND n.team_id = s.team_id
    GROUP BY s.grp, t.id, t.name, t.short_name
    ORDER BY s.grp, pts DESC, nrr DESC NULLS LAST`;
  const form = await sql<{ team_id: number; winner_id: number | null }[]>`
    SELECT t.team_id, m.winner_id FROM matches m CROSS JOIN LATERAL (VALUES (m.team1_id), (m.team2_id)) AS t(team_id)
    WHERE m.season_id = ${seasonId} AND NOT m.is_playoff ORDER BY m.start_date, m.match_number NULLS LAST`;
  const formOf = (tid: number) =>
    form.filter((f) => f.team_id === tid).slice(-5).map((f) => (f.winner_id === null ? "N" : f.winner_id === tid ? "W" : "L") as StandingRow["form"][number]);

  const groups = new Map<string, StandingRow[]>();
  for (const r of rows) {
    const list = groups.get(r.grp) ?? [];
    list.push({ team: team(r.tid, r.tname, r.tshort), played: r.p, won: r.w, lost: r.l, noResult: r.nr, points: r.pts, nrr: r.nrr, form: formOf(r.tid) });
    groups.set(r.grp, list);
  }
  // First-round groups (letters) before later stages (numbers or stage names).
  const rank = (g: string) => (/^[A-Z]$/.test(g) ? 0 : /^\d+$/.test(g) ? 1 : 2);
  return [...groups]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, "en", { numeric: true }))
    .map(([key, rows]) => ({ key, name: groupLabel(key), rows }));
}

// ---------- season overview ----------

function playerLines(rows: { player_id: string; name: string; tid: number; tname: string; tshort: string; value: number; detail: string; match_id?: string }[]) {
  return rows.map((r) => ({ playerId: r.player_id, name: r.name, team: team(r.tid, r.tname, r.tshort), value: Number(r.value), detail: r.detail, ...(r.match_id ? { matchId: r.match_id } : {}) }));
}

const byTeam = (sql: Sql, col: string, teamId?: number) => (teamId ? sql`AND ${sql(col)} = ${teamId}` : sql``);

async function topBatters(sql: Sql, seasonId: string, order: "runs" | "sixes" | "fours", limit: number, teamId?: number) {
  const col = sql(order);
  return playerLines(await sql`
    SELECT b.player_id, p.name, t.id AS tid, t.name AS tname, t.short_name AS tshort, SUM(b.${col})::int AS value,
      COUNT(*) || ' inns · ' || SUM(b.runs) || ' runs · SR ' || ROUND(SUM(b.runs)::numeric * 100 / NULLIF(SUM(b.balls), 0), 1) AS detail
    FROM batting b JOIN matches m ON m.id = b.match_id JOIN players p ON p.id = b.player_id JOIN teams t ON t.id = b.team_id
    WHERE m.season_id = ${seasonId} AND b.innings_no <= 2 ${byTeam(sql, "b.team_id", teamId)}
    GROUP BY b.player_id, p.name, t.id, t.name, t.short_name
    HAVING SUM(b.${col}) > 0
    ORDER BY value DESC, SUM(b.balls) ASC LIMIT ${limit}`);
}

async function topBowlers(sql: Sql, seasonId: string, limit: number, teamId?: number) {
  return playerLines(await sql`
    SELECT w.player_id, p.name, t.id AS tid, t.name AS tname, t.short_name AS tshort, SUM(w.wickets)::int AS value,
      COUNT(*) || ' inns · ' || SUM(w.runs) || ' runs · econ ' || ROUND(SUM(w.runs)::numeric * 6 / NULLIF(SUM(w.legal_balls), 0), 2) AS detail
    FROM bowling w JOIN matches m ON m.id = w.match_id JOIN players p ON p.id = w.player_id JOIN teams t ON t.id = w.team_id
    WHERE m.season_id = ${seasonId} AND w.innings_no <= 2 ${byTeam(sql, "w.team_id", teamId)}
    GROUP BY w.player_id, p.name, t.id, t.name, t.short_name
    HAVING SUM(w.wickets) > 0
    ORDER BY value DESC, SUM(w.runs) ASC LIMIT ${limit}`);
}

async function highestScores(sql: Sql, seasonId: string, limit: number, teamId?: number) {
  return playerLines(await sql`
    SELECT b.player_id, p.name, t.id AS tid, t.name AS tname, t.short_name AS tshort, b.runs AS value, b.match_id,
      b.runs || CASE WHEN b.out_kind IS NULL THEN '*' ELSE '' END || ' (' || b.balls || ') vs ' || o.short_name AS detail
    FROM batting b JOIN matches m ON m.id = b.match_id JOIN players p ON p.id = b.player_id JOIN teams t ON t.id = b.team_id
      JOIN teams o ON o.id = CASE WHEN m.team1_id = b.team_id THEN m.team2_id ELSE m.team1_id END
    WHERE m.season_id = ${seasonId} AND b.innings_no <= 2 ${byTeam(sql, "b.team_id", teamId)}
    ORDER BY b.runs DESC, b.balls ASC LIMIT ${limit}`) as (PlayerLine & { matchId: string })[];
}

async function bestBowling(sql: Sql, seasonId: string, limit: number, teamId?: number) {
  return playerLines(await sql`
    SELECT w.player_id, p.name, t.id AS tid, t.name AS tname, t.short_name AS tshort, w.wickets AS value, w.match_id,
      w.wickets || '/' || w.runs || ' (' || (w.legal_balls / 6) || '.' || (w.legal_balls % 6) || ') vs ' || o.short_name AS detail
    FROM bowling w JOIN matches m ON m.id = w.match_id JOIN players p ON p.id = w.player_id JOIN teams t ON t.id = w.team_id
      JOIN teams o ON o.id = CASE WHEN m.team1_id = w.team_id THEN m.team2_id ELSE m.team1_id END
    WHERE m.season_id = ${seasonId} AND w.innings_no <= 2 AND w.wickets > 0 ${byTeam(sql, "w.team_id", teamId)}
    ORDER BY w.wickets DESC, w.runs ASC LIMIT ${limit}`) as (PlayerLine & { matchId: string })[];
}

export async function seasonDetail(sql: Sql, seasonId: string): Promise<SeasonDetail | null> {
  const [s] = await sql<{
    id: string; label: string; year: number; start_date: string; end_date: string; league_id: string; lname: string; lshort: string;
    format: "T20" | "ODI"; kind: "franchise" | "international";
    cid: number | null; cname: string | null; cshort: string | null; rid: number | null; rname: string | null; rshort: string | null;
  }[]>`
    SELECT s.id, s.label, s.year, s.start_date::text, s.end_date::text, l.id AS league_id, l.name AS lname, l.short_name AS lshort, l.format, l.kind,
           c.id AS cid, c.name AS cname, c.short_name AS cshort, r.id AS rid, r.name AS rname, r.short_name AS rshort
    FROM seasons s JOIN leagues l ON l.id = s.league_id LEFT JOIN teams c ON c.id = s.champion_id LEFT JOIN teams r ON r.id = s.runner_up_id
    WHERE s.id = ${seasonId}`;
  if (!s) return null;

  const [table, matches, runs, wickets, sixes, high, top, best, totals] = await Promise.all([
    standings(sql, seasonId),
    matchSummaries(sql, { seasonId }),
    topBatters(sql, seasonId, "runs", 5),
    topBowlers(sql, seasonId, 5),
    topBatters(sql, seasonId, "sixes", 5),
    sql<{ match_id: string; innings_no: number; tid: number; tname: string; tshort: string; runs: number; wickets: number; legal_balls: number; oid: number; oname: string; oshort: string }[]>`
      SELECT i.match_id, i.innings_no, t.id AS tid, t.name AS tname, t.short_name AS tshort, i.runs, i.wickets, i.legal_balls,
             o.id AS oid, o.name AS oname, o.short_name AS oshort
      FROM innings i JOIN matches m ON m.id = i.match_id JOIN teams t ON t.id = i.batting_team_id JOIN teams o ON o.id = i.bowling_team_id
      WHERE m.season_id = ${seasonId} AND NOT i.super_over ORDER BY i.runs DESC LIMIT 1`,
    highestScores(sql, seasonId, 1),
    bestBowling(sql, seasonId, 1),
    sql<{ matches: number; runs: number; wickets: number; sixes: number; fours: number }[]>`
      SELECT (SELECT COUNT(*) FROM matches WHERE season_id = ${seasonId})::int AS matches,
             COALESCE(SUM(i.runs), 0)::int AS runs, COALESCE(SUM(i.wickets), 0)::int AS wickets,
             (SELECT COALESCE(SUM(b.sixes), 0) FROM batting b JOIN matches m2 ON m2.id = b.match_id WHERE m2.season_id = ${seasonId})::int AS sixes,
             (SELECT COALESCE(SUM(b.fours), 0) FROM batting b JOIN matches m2 ON m2.id = b.match_id WHERE m2.season_id = ${seasonId})::int AS fours
      FROM innings i JOIN matches m ON m.id = i.match_id WHERE m.season_id = ${seasonId} AND NOT i.super_over`,
  ]);

  await withPhotos(sql, runs, wickets, sixes, top, best);
  const final = matches.find((m) => m.stage === "Final") ?? null;
  const notes = ["Matches abandoned without a ball being bowled aren't in our data, so a few teams may show fewer games and points than the official table."];
  if (s.kind === "international") notes.push("Matches involving Afghanistan aren't available from our data source (Cricsheet), so some group tables are incomplete.");
  const h = high[0];

  return {
    season: {
      id: s.id, label: s.label, year: s.year, startDate: s.start_date, endDate: s.end_date, inProgress: !final,
      champion: s.cid ? team(s.cid, s.cname!, s.cshort!) : null, runnerUp: s.rid ? team(s.rid, s.rname!, s.rshort!) : null,
    },
    league: { id: s.league_id, name: s.lname, shortName: s.lshort, format: s.format, kind: s.kind },
    final,
    playoffs: matches.filter((m) => m.isPlayoff),
    standings: table,
    totals: totals[0],
    leaders: { runs, wickets, sixes },
    records: {
      highestTotal: h ? { inningsNo: h.innings_no, team: team(h.tid, h.tname, h.tshort), runs: h.runs, wickets: h.wickets, overs: oversOf(h.legal_balls), superOver: false, matchId: h.match_id, against: team(h.oid, h.oname, h.oshort) } : null,
      highestScore: top[0] ?? null,
      bestBowling: best[0] ?? null,
    },
    notes,
    liveMatchId: seasonId === DEMO_SEASON && !final ? "demo" : null,
    predictionMatchIds: liveMatchesOf(seasonId),
  };
}

// ---------- stats ----------

export async function seasonStats(sql: Sql, seasonId: string): Promise<{ players: PlayerStats; teams: TeamStatsRow[] } | null> {
  const [s] = await sql<{ league_id: string; format: "T20" | "ODI" }[]>`
    SELECT s.league_id, l.format FROM seasons s JOIN leagues l ON l.id = s.league_id WHERE s.id = ${seasonId}`;
  if (!s) return null;
  const min = MIN_BALLS[s.league_id] ?? MIN_BALLS.ipl;
  const ph = PHASES[s.format];

  const [runs, wickets, sixes, fours, sr, econ, highs, bests, teams] = await Promise.all([
    topBatters(sql, seasonId, "runs", 10),
    topBowlers(sql, seasonId, 10),
    topBatters(sql, seasonId, "sixes", 10),
    topBatters(sql, seasonId, "fours", 10),
    sql`
      SELECT b.player_id, p.name, t.id AS tid, t.name AS tname, t.short_name AS tshort,
        ROUND(SUM(b.runs)::numeric * 100 / SUM(b.balls), 2)::float8 AS value,
        SUM(b.runs) || ' runs off ' || SUM(b.balls) || ' balls' AS detail
      FROM batting b JOIN matches m ON m.id = b.match_id JOIN players p ON p.id = b.player_id JOIN teams t ON t.id = b.team_id
      WHERE m.season_id = ${seasonId} AND b.innings_no <= 2
      GROUP BY b.player_id, p.name, t.id, t.name, t.short_name HAVING SUM(b.balls) >= ${min.sr}
      ORDER BY value DESC LIMIT 10`,
    sql`
      SELECT w.player_id, p.name, t.id AS tid, t.name AS tname, t.short_name AS tshort,
        ROUND(SUM(w.runs)::numeric * 6 / SUM(w.legal_balls), 2)::float8 AS value,
        (SUM(w.legal_balls) / 6) || '.' || (SUM(w.legal_balls) % 6) || ' overs · ' || SUM(w.wickets) || ' wkts' AS detail
      FROM bowling w JOIN matches m ON m.id = w.match_id JOIN players p ON p.id = w.player_id JOIN teams t ON t.id = w.team_id
      WHERE m.season_id = ${seasonId} AND w.innings_no <= 2
      GROUP BY w.player_id, p.name, t.id, t.name, t.short_name HAVING SUM(w.legal_balls) >= ${min.econ}
      ORDER BY value ASC LIMIT 10`,
    highestScores(sql, seasonId, 10),
    bestBowling(sql, seasonId, 10),
    sql<{ tid: number; tname: string; tshort: string; matches: number; avg_score: number; highest: number; lowest: number | null; run_rate: number; economy: number; sixes: number; fours: number; pp_rate: number; death_rate: number }[]>`
      WITH inn AS (
        SELECT i.*, m.overs_limit FROM innings i JOIN matches m ON m.id = i.match_id WHERE m.season_id = ${seasonId} AND NOT i.super_over
      ),
      bat AS (
        SELECT batting_team_id AS tid, COUNT(DISTINCT match_id)::int AS matches, ROUND(AVG(runs), 1)::float8 AS avg_score, MAX(runs)::int AS highest,
          MIN(runs) FILTER (WHERE all_out OR legal_balls >= overs_limit * 6)::int AS lowest,
          ROUND(SUM(runs)::numeric * 6 / NULLIF(SUM(legal_balls), 0), 2)::float8 AS run_rate
        FROM inn GROUP BY batting_team_id
      ),
      bowl AS (
        SELECT bowling_team_id AS tid, ROUND(SUM(runs)::numeric * 6 / NULLIF(SUM(legal_balls), 0), 2)::float8 AS economy FROM inn GROUP BY bowling_team_id
      ),
      bnd AS (
        SELECT b.team_id AS tid, SUM(b.sixes)::int AS sixes, SUM(b.fours)::int AS fours
        FROM batting b JOIN matches m ON m.id = b.match_id WHERE m.season_id = ${seasonId} AND b.innings_no <= 2 GROUP BY b.team_id
      ),
      phase AS (
        SELECT i.batting_team_id AS tid,
          ROUND(SUM(d.runs_batter + d.runs_extras) FILTER (WHERE d.over BETWEEN ${ph.pp[0]} AND ${ph.pp[1]})::numeric * 6
            / NULLIF(COUNT(*) FILTER (WHERE d.over BETWEEN ${ph.pp[0]} AND ${ph.pp[1]} AND d.wides = 0 AND d.noballs = 0), 0), 2)::float8 AS pp_rate,
          ROUND(SUM(d.runs_batter + d.runs_extras) FILTER (WHERE d.over BETWEEN ${ph.death[0]} AND ${ph.death[1]})::numeric * 6
            / NULLIF(COUNT(*) FILTER (WHERE d.over BETWEEN ${ph.death[0]} AND ${ph.death[1]} AND d.wides = 0 AND d.noballs = 0), 0), 2)::float8 AS death_rate
        FROM deliveries d JOIN inn i ON i.match_id = d.match_id AND i.innings_no = d.innings_no
        GROUP BY i.batting_team_id
      )
      SELECT t.id AS tid, t.name AS tname, t.short_name AS tshort, bat.matches, bat.avg_score, bat.highest, bat.lowest, bat.run_rate,
             bowl.economy, COALESCE(bnd.sixes, 0) AS sixes, COALESCE(bnd.fours, 0) AS fours, phase.pp_rate, phase.death_rate
      FROM bat JOIN teams t ON t.id = bat.tid LEFT JOIN bowl ON bowl.tid = bat.tid LEFT JOIN bnd ON bnd.tid = bat.tid LEFT JOIN phase ON phase.tid = bat.tid
      ORDER BY bat.run_rate DESC`,
  ]);

  const strikeRate = playerLines(sr as never), economy = playerLines(econ as never);
  await withPhotos(sql, runs, wickets, sixes, fours, strikeRate, economy, highs, bests);
  return {
    players: {
      runs, wickets, sixes, fours, strikeRate, economy,
      highestScores: highs, bestBowling: bests,
    },
    teams: teams.map((r) => ({
      team: team(r.tid, r.tname, r.tshort), matches: r.matches, avgScore: r.avg_score, highest: r.highest, lowest: r.lowest,
      runRate: r.run_rate, economy: r.economy, sixes: r.sixes, fours: r.fours, powerplayRate: r.pp_rate, deathRate: r.death_rate,
    })),
  };
}

// ---------- teams ----------

function ordinal(n: number) {
  const suffix = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (suffix[(v - 20) % 10] ?? suffix[v] ?? suffix[0]);
}

export async function teamSeason(sql: Sql, seasonId: string, teamId: number): Promise<TeamSeason | null> {
  const detail = await seasonDetail(sql, seasonId);
  if (!detail) return null;
  const [all, squad, inns, wins, topRuns, topWkts, topSixes, bestInns, bestBowl] = await Promise.all([
    matchSummaries(sql, { seasonId }),
    sql<SquadRow[]>`
      SELECT mp.player_id AS "playerId", p.name, COUNT(DISTINCT mp.match_id)::int AS matches,
        COALESCE((SELECT SUM(b.runs) FROM batting b JOIN matches m2 ON m2.id = b.match_id WHERE m2.season_id = ${seasonId} AND b.player_id = mp.player_id AND b.innings_no <= 2), 0)::int AS runs,
        COALESCE((SELECT SUM(w.wickets) FROM bowling w JOIN matches m2 ON m2.id = w.match_id WHERE m2.season_id = ${seasonId} AND w.player_id = mp.player_id AND w.innings_no <= 2), 0)::int AS wickets
      FROM match_players mp JOIN matches m ON m.id = mp.match_id JOIN players p ON p.id = mp.player_id
      WHERE m.season_id = ${seasonId} AND mp.team_id = ${teamId}
      GROUP BY mp.player_id, p.name ORDER BY matches DESC, runs DESC, p.name`,
    sql<{ match_id: string; runs: number; wickets: number; legal_balls: number; complete: boolean; oid: number; oname: string; oshort: string }[]>`
      SELECT i.match_id, i.runs, i.wickets, i.legal_balls, o.id AS oid, o.name AS oname, o.short_name AS oshort,
        (i.all_out OR i.legal_balls >= COALESCE(i.target_overs, m.overs_limit) * 6) AS complete
      FROM innings i JOIN matches m ON m.id = i.match_id JOIN teams o ON o.id = i.bowling_team_id
      WHERE m.season_id = ${seasonId} AND i.batting_team_id = ${teamId} AND NOT i.super_over`,
    sql<{ id: string; runs: number | null; wkts: number | null; oid: number; oname: string; oshort: string }[]>`
      SELECT m.id, m.win_by_runs AS runs, m.win_by_wickets AS wkts, o.id AS oid, o.name AS oname, o.short_name AS oshort
      FROM matches m JOIN teams o ON o.id = CASE WHEN m.team1_id = ${teamId} THEN m.team2_id ELSE m.team1_id END
      WHERE m.season_id = ${seasonId} AND m.winner_id = ${teamId} AND m.decided_by IS NULL`,
    topBatters(sql, seasonId, "runs", 1, teamId),
    topBowlers(sql, seasonId, 1, teamId),
    topBatters(sql, seasonId, "sixes", 1, teamId),
    highestScores(sql, seasonId, 1, teamId),
    bestBowling(sql, seasonId, 1, teamId),
  ]);
  const matches = all.filter((m) => m.team1.id === teamId || m.team2.id === teamId);
  if (!matches.length) return null;
  await withPhotos(sql, squad, topRuns, topWkts, topSixes, bestInns, bestBowl);
  const t = matches[0].team1.id === teamId ? matches[0].team1 : matches[0].team2;

  const won = matches.filter((m) => m.winnerId === teamId).length;
  const noResult = matches.filter((m) => m.winnerId === null).length;

  // Latest stage the team played in (World Cups list first-round groups before super stages).
  const group = [...detail.standings].reverse().find((g) => g.rows.some((r) => r.team.id === teamId));
  const position = group ? group.rows.findIndex((r) => r.team.id === teamId) : -1;
  const row = group?.rows[position];
  const multi = detail.standings.length > 1;
  const standing = group && row
    ? { group: multi ? group.name : "League stage", position: position + 1, teams: group.rows.length, points: row.points, nrr: row.nrr }
    : null;

  let finish = standing ? `Finished ${ordinal(standing.position)}${multi ? ` in ${group!.name}` : ""}` : "";
  const lastPlayoff = matches.filter((m) => m.isPlayoff).at(-1);
  if (detail.season.champion?.id === teamId) finish = "Champions";
  else if (detail.season.runnerUp?.id === teamId) finish = "Runners-up";
  else if (lastPlayoff?.stage === "3rd Place Play-Off") finish = lastPlayoff.winnerId === teamId ? "Third place" : "Fourth place";
  else if (lastPlayoff && lastPlayoff.winnerId === teamId && lastPlayoff.stage !== "Final") finish = "Reached the Final";
  else if (lastPlayoff && lastPlayoff.winnerId !== teamId) finish = `Lost in the ${lastPlayoff.stage ?? "playoffs"}`;

  const innings = (r: (typeof inns)[number]): TeamInnings =>
    ({ matchId: r.match_id, runs: r.runs, wickets: r.wickets, overs: oversOf(r.legal_balls), against: team(r.oid, r.oname, r.oshort) });
  const highest = inns.reduce<(typeof inns)[number] | null>((a, b) => (!a || b.runs > a.runs ? b : a), null);
  const lowest = inns.filter((i) => i.complete).reduce<(typeof inns)[number] | null>((a, b) => (!a || b.runs < a.runs ? b : a), null);
  const bestWin = (key: "runs" | "wkts"): TeamWin | null => {
    const w = wins.filter((x) => x[key] !== null).sort((a, b) => b[key]! - a[key]!)[0];
    return w ? { matchId: w.id, against: team(w.oid, w.oname, w.oshort), margin: w[key]! } : null;
  };

  return {
    season: { ...detail.season },
    league: detail.league,
    team: t,
    played: matches.length,
    won,
    lost: matches.length - won - noResult,
    noResult,
    standing,
    finish,
    matches,
    records: {
      highestTotal: highest ? innings(highest) : null,
      lowestTotal: lowest ? innings(lowest) : null,
      biggestWinByRuns: bestWin("runs"),
      biggestWinByWickets: bestWin("wkts"),
      topScorer: topRuns[0] ?? null,
      topWicketTaker: topWkts[0] ?? null,
      mostSixes: topSixes[0] ?? null,
      bestInnings: bestInns[0] ?? null,
      bestBowling: bestBowl[0] ?? null,
    },
    squad,
  };
}

// ---------- full match ----------

const NOT_OUT_KINDS = new Set(["retired hurt", "retired not out"]);

function dismissal(kind: string | null, bowler: string | null, fielders: string[] | null): string {
  if (!kind) return "not out";
  const f = fielders?.[0];
  switch (kind) {
    case "caught": return `c ${f ?? "sub"} b ${bowler}`;
    case "caught and bowled": return `c & b ${bowler}`;
    case "bowled": return `b ${bowler}`;
    case "lbw": return `lbw b ${bowler}`;
    case "stumped": return `st ${f ?? ""} b ${bowler}`;
    case "hit wicket": return `hit wicket b ${bowler}`;
    case "run out": return `run out${fielders?.length ? ` (${fielders.join("/")})` : ""}`;
    default: return kind;
  }
}

function eventOf(d: { runs_batter: number; wides: number; noballs: number; byes: number; legbyes: number; wicket_kind: string | null }): BallEvent {
  if (d.wicket_kind && !NOT_OUT_KINDS.has(d.wicket_kind)) return "wicket";
  if (d.wides) return "wide";
  if (d.noballs) return "noball";
  if (d.runs_batter === 6) return "six";
  if (d.runs_batter === 4) return "four";
  if (d.runs_batter > 0) return "run";
  if (d.byes) return "bye";
  if (d.legbyes) return "legbye";
  return "dot";
}

export async function historicalMatch(sql: Sql, id: string): Promise<HistoricalMatch | null> {
  const [m] = await sql<{ league_id: string; lname: string; season_id: string; slabel: string; toss: string | null; player_of_match: string[]; method: string | null; overs_limit: number }[]>`
    SELECT m.league_id, l.short_name AS lname, m.season_id, s.label AS slabel, m.player_of_match, m.method, m.overs_limit,
      CASE WHEN m.toss_winner_id IS NULL THEN NULL ELSE tw.name || ' won the toss and chose to ' || m.toss_decision END AS toss
    FROM matches m JOIN leagues l ON l.id = m.league_id JOIN seasons s ON s.id = m.season_id LEFT JOIN teams tw ON tw.id = m.toss_winner_id
    WHERE m.id = ${id}`;
  if (!m) return null;

  const [[summary], inns, bat, bowl, dels, xi] = await Promise.all([
    matchSummaries(sql, { ids: [id] }),
    sql<{ innings_no: number; tid: number; tname: string; tshort: string; oid: number; oname: string; oshort: string; runs: number; wickets: number; legal_balls: number; super_over: boolean; target_runs: number | null }[]>`
      SELECT i.innings_no, t.id AS tid, t.name AS tname, t.short_name AS tshort, o.id AS oid, o.name AS oname, o.short_name AS oshort,
             i.runs, i.wickets, i.legal_balls, i.super_over, i.target_runs
      FROM innings i JOIN teams t ON t.id = i.batting_team_id JOIN teams o ON o.id = i.bowling_team_id WHERE i.match_id = ${id} ORDER BY i.innings_no`,
    sql<{ innings_no: number; player_id: string; name: string; runs: number; balls: number; fours: number; sixes: number; out_kind: string | null; bowler: string | null; fielders: string[] | null }[]>`
      SELECT b.innings_no, b.player_id, p.name, b.runs, b.balls, b.fours, b.sixes, b.out_kind, bp.name AS bowler, b.fielders
      FROM batting b JOIN players p ON p.id = b.player_id LEFT JOIN players bp ON bp.id = b.bowler_id
      WHERE b.match_id = ${id} ORDER BY b.innings_no, b.position`,
    sql<{ innings_no: number; player_id: string; name: string; legal_balls: number; maidens: number; runs: number; wickets: number; dots: number; wides: number; noballs: number }[]>`
      SELECT w.innings_no, w.player_id, p.name, w.legal_balls, w.maidens, w.runs, w.wickets, w.dots, w.wides, w.noballs
      FROM bowling w JOIN players p ON p.id = w.player_id WHERE w.match_id = ${id}
      ORDER BY w.innings_no, (SELECT MIN(idx) FROM deliveries d WHERE d.match_id = w.match_id AND d.innings_no = w.innings_no AND d.bowler_id = w.player_id)`,
    sql<{ innings_no: number; idx: number; over: number; batter: string; non_striker: string; bowler: string; runs_batter: number; runs_extras: number; wides: number; noballs: number; byes: number; legbyes: number; penalty: number; wicket_kind: string | null; player_out: string | null; fielders: string[] | null }[]>`
      SELECT d.innings_no, d.idx, d.over, pb.name AS batter, pn.name AS non_striker, pw.name AS bowler, d.runs_batter, d.runs_extras,
             d.wides, d.noballs, d.byes, d.legbyes, d.penalty, d.wicket_kind, po.name AS player_out, d.fielders
      FROM deliveries d JOIN players pb ON pb.id = d.batter_id JOIN players pn ON pn.id = d.non_striker_id JOIN players pw ON pw.id = d.bowler_id
        LEFT JOIN players po ON po.id = d.player_out_id
      WHERE d.match_id = ${id} ORDER BY d.innings_no, d.idx`,
    sql<{ team_id: number; player_id: string; name: string }[]>`
      SELECT mp.team_id, mp.player_id, p.name FROM match_players mp JOIN players p ON p.id = mp.player_id WHERE mp.match_id = ${id}`,
  ]);

  const balls: Ball[] = [];
  const cards: InningsCard[] = inns.map((i) => {
    const battingTeam = team(i.tid, i.tname, i.tshort);
    const bowlingTeam = team(i.oid, i.oname, i.oshort);
    const ds = dels.filter((d) => d.innings_no === i.innings_no);
    const extras = { total: 0, wides: 0, noballs: 0, byes: 0, legbyes: 0, penalty: 0 };
    const fow: InningsCard["fallOfWickets"] = [];
    const partnerships: InningsCard["partnerships"] = [];
    let runs = 0, wickets = 0, legal = 0, pRuns = 0, pBalls = 0;
    let pair: [string, string] | null = null;
    const target = i.innings_no === 2 && !i.super_over ? i.target_runs ?? (inns[0] ? inns[0].runs + 1 : null) : null;

    for (const d of ds) {
      if (!pair) pair = [d.batter, d.non_striker];
      const isLegal = !d.wides && !d.noballs;
      const total = d.runs_batter + d.runs_extras;
      runs += total;
      pRuns += total;
      if (isLegal) { legal++; pBalls++; }
      extras.wides += d.wides; extras.noballs += d.noballs; extras.byes += d.byes; extras.legbyes += d.legbyes; extras.penalty += d.penalty;
      const event = eventOf(d);
      if (event === "wicket") {
        wickets++;
        fow.push({ wicket: wickets, score: runs, over: oversOf(legal), player: d.player_out ?? "" });
        partnerships.push({ wicket: wickets, runs: pRuns, balls: pBalls, batters: pair });
        pRuns = 0; pBalls = 0; pair = null;
      }
      const ballsLeft = m.overs_limit * 6 - legal;
      const label = `${d.over}.${Math.max(legal - d.over * 6, 0)}`;
      const who = `${d.bowler} to ${d.batter}`;
      const commentary =
        event === "wicket" ? `${who}, OUT! ${d.player_out} ${d.wicket_kind}${d.fielders?.length ? ` (${d.fielders.join(", ")})` : ""}.`
        : event === "six" ? `${who}, SIX!` : event === "four" ? `${who}, FOUR!`
        : event === "wide" ? `${who}, wide${total > 1 ? `, ${total} runs` : ""}.`
        : event === "noball" ? `${who}, no-ball, ${total} run${total === 1 ? "" : "s"}.`
        : event === "bye" ? `${who}, ${total} bye${total === 1 ? "" : "s"}.`
        : event === "legbye" ? `${who}, ${total} leg bye${total === 1 ? "" : "s"}.`
        : event === "run" ? `${who}, ${d.runs_batter} run${d.runs_batter === 1 ? "" : "s"}.` : `${who}, no run.`;
      balls.push({
        type: "ball", seq: balls.length + 1, matchId: id, game: 1, innings: i.innings_no, over: d.over, label, legal: isLegal,
        battingTeam: battingTeam.name, bowlingTeam: bowlingTeam.name, batter: d.batter, nonStriker: d.non_striker, bowler: d.bowler,
        runs: { batter: d.runs_batter, extras: d.runs_extras, total },
        extras: d.runs_extras ? { ...(d.wides ? { wides: d.wides } : {}), ...(d.noballs ? { noballs: d.noballs } : {}), ...(d.byes ? { byes: d.byes } : {}), ...(d.legbyes ? { legbyes: d.legbyes } : {}), ...(d.penalty ? { penalty: d.penalty } : {}) } : null,
        wicket: d.wicket_kind ? { kind: d.wicket_kind, playerOut: d.player_out ?? "", fielders: d.fielders ?? [] } : null,
        event,
        score: { runs, wickets, legalBalls: legal, overs: oversOf(legal), runRate: legal ? Math.round((runs * 600) / legal) / 100 : 0 },
        target, requiredRunRate: target !== null && ballsLeft > 0 ? Math.round(((target - runs) * 600) / ballsLeft) / 100 : null,
        commentary, ts: 0,
      });
    }
    if (pair && (pRuns > 0 || pBalls > 0)) partnerships.push({ wicket: wickets + 1, runs: pRuns, balls: pBalls, batters: pair });
    extras.total = extras.wides + extras.noballs + extras.byes + extras.legbyes + extras.penalty;

    const batting: BattingCardRow[] = bat.filter((b) => b.innings_no === i.innings_no).map((b) => ({
      playerId: b.player_id, name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes,
      strikeRate: b.balls ? Math.round((b.runs * 1000) / b.balls) / 10 : 0, dismissal: dismissal(b.out_kind, b.bowler, b.fielders),
    }));
    const batted = new Set(batting.map((b) => b.name));
    const didNotBat = i.super_over ? [] : xi.filter((p) => p.team_id === i.tid && !batted.has(p.name)).map((p) => p.name);
    const bowling: BowlingCardRow[] = bowl.filter((w) => w.innings_no === i.innings_no).map((w) => ({
      playerId: w.player_id, name: w.name, overs: oversOf(w.legal_balls), maidens: w.maidens, runs: w.runs, wickets: w.wickets,
      economy: w.legal_balls ? Math.round((w.runs * 600) / w.legal_balls) / 100 : 0, dots: w.dots, wides: w.wides, noballs: w.noballs,
    }));
    return {
      inningsNo: i.innings_no, team: battingTeam, runs: i.runs, wickets: i.wickets, overs: oversOf(i.legal_balls), superOver: i.super_over,
      target, extras, batting, didNotBat, bowling, fallOfWickets: fow, partnerships,
    };
  });

  return {
    match: { ...summary, leagueId: m.league_id, leagueName: m.lname, seasonId: m.season_id, seasonLabel: m.slabel, toss: m.toss, playerOfMatch: m.player_of_match, method: m.method },
    innings: cards,
    balls,
    photos: Object.fromEntries(await photosOf(sql, xi.map((p) => p.player_id))),
  };
}
