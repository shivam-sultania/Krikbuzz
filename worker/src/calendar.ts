// Calendar and home-page match lists: historical results, live matches and upcoming fixtures as one item shape.
import type postgres from "postgres";
import type { CalendarItem, CalendarLeague, CalendarMonth, HomeMatches } from "../../shared/calendar";
import type { MatchSummary } from "../../shared/history";
import type { MatchState } from "../../shared/live";
import { LIVE_MATCH_SEASONS, matchSummaries } from "./history";

type Sql = postgres.Sql;

const SHORT_NAMES: Record<string, string> = { t20i: "T20I", csat20: "CSA T20" };

interface FixtureRow {
  id: number; league_id: string; league_name: string; series: string | null; round: string | null;
  team1_name: string; team1_code: string; team2_name: string; team2_code: string; starts_at: Date; venue: string | null; city: string | null;
}

const UPCOMING = (sql: Sql) => sql`status = 'NS' AND starts_at > now()`;
const leagueOfSeason = (seasonId: string) => seasonId.split("-")[0];
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

async function leagueMap(sql: Sql): Promise<Map<string, CalendarLeague>> {
  const rows = await sql<{ id: string; name: string; short_name: string }[]>`SELECT id, name, short_name FROM leagues ORDER BY sort_order`;
  return new Map(rows.map((r) => [r.id, { id: r.id, name: r.name, shortName: r.short_name }]));
}

function resultItem(m: MatchSummary, seasonId: string, league: CalendarLeague): CalendarItem {
  const score = (teamId: number) => {
    const i = m.innings.find((x) => x.team.id === teamId && !x.superOver);
    return i ? `${i.runs}/${i.wickets} (${i.overs})` : null;
  };
  return {
    id: m.id, status: "result", date: m.date, startsAt: null, league, seasonId,
    label: m.stage ?? (m.group ? `Group ${m.group}` : m.matchNumber ? `Match ${m.matchNumber}` : null),
    venue: m.city ?? m.venue,
    teams: [m.team1, m.team2].map((t) => ({ id: t.id, name: t.name, shortName: t.shortName, score: score(t.id) })) as CalendarItem["teams"],
    winnerId: m.winnerId, resultText: m.resultText, href: `/match?id=${m.id}`,
  };
}

function fixtureItem(f: FixtureRow, leagues: Map<string, CalendarLeague>): CalendarItem {
  return {
    id: `fx-${f.id}`, status: "upcoming", date: isoDay(f.starts_at), startsAt: f.starts_at.toISOString(),
    league: leagues.get(f.league_id) ?? { id: f.league_id, name: f.league_name, shortName: SHORT_NAMES[f.league_id] ?? f.league_name },
    seasonId: null,
    label: [f.round, f.league_id === "t20i" ? f.series : null].filter(Boolean).join(" · ") || null,
    venue: f.city ?? f.venue,
    teams: [
      { id: null, name: f.team1_name, shortName: f.team1_code, score: null },
      { id: null, name: f.team2_name, shortName: f.team2_code, score: null },
    ],
    winnerId: null, resultText: null, href: null,
  };
}

/** Live matches as calendar items, dated today; scores are left to the live feed. */
async function liveItems(sql: Sql, live: MatchState[], leagues: Map<string, CalendarLeague>): Promise<CalendarItem[]> {
  const names = live.flatMap((s) => s.game.teams);
  const shorts = new Map(
    names.length
      ? (await sql<{ name: string; short_name: string }[]>`SELECT name, short_name FROM teams WHERE name = ANY(${names})`).map((r) => [r.name, r.short_name])
      : [],
  );
  return live.map((s) => {
    const seasonId = LIVE_MATCH_SEASONS[s.id] ?? null;
    const league = (seasonId && leagues.get(leagueOfSeason(seasonId))) || { id: "live", name: "Live", shortName: "Live" };
    return {
      id: s.id, status: "live", date: isoDay(new Date()), startsAt: null, league, seasonId,
      label: s.game.title.replace(/^.*? (Final|Qualifier \d|Eliminator)$/, "$1"),
      venue: s.game.city ?? s.game.venue,
      teams: s.game.teams.slice(0, 2).map((name) => ({ id: null, name, shortName: shorts.get(name) ?? name, score: null })) as CalendarItem["teams"],
      winnerId: null, resultText: null, href: `/match?id=${s.id}`,
    };
  });
}

async function results(sql: Sql, rows: { id: string; season_id: string; league_id: string }[], leagues: Map<string, CalendarLeague>) {
  const summaries = await matchSummaries(sql, { ids: rows.map((r) => r.id) });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return summaries.map((m) => {
    const r = byId.get(m.id)!;
    return resultItem(m, r.season_id, leagues.get(r.league_id)!);
  });
}

export async function calendarMonth(sql: Sql, month: string, league: string | null, live: MatchState[]): Promise<CalendarMonth> {
  const from = `${month}-01`;
  const [y, mo] = month.split("-").map(Number);
  const to = isoDay(new Date(Date.UTC(y, mo, 0)));
  const byLeague = (col: string) => (league ? sql`AND ${sql(col)} = ${league}` : sql``);
  const leagues = await leagueMap(sql);

  const [matchRows, fixtureRows, bounds, fixtureLeagues] = await Promise.all([
    sql<{ id: string; season_id: string; league_id: string }[]>`
      SELECT id, season_id, league_id FROM matches WHERE start_date BETWEEN ${from} AND ${to} ${byLeague("league_id")}`,
    // A day either side, because the browser places fixtures on local dates.
    sql<FixtureRow[]>`
      SELECT * FROM fixtures WHERE ${UPCOMING(sql)} AND starts_at >= ${from}::date - 1 AND starts_at < ${to}::date + 2 ${byLeague("league_id")}
      ORDER BY starts_at`,
    sql<{ prev_m: string | null; next_m: string | null; prev_f: string | null; next_f: string | null }[]>`
      SELECT
        (SELECT MAX(start_date)::text FROM matches WHERE start_date < ${from} ${byLeague("league_id")}) AS prev_m,
        (SELECT MIN(start_date)::text FROM matches WHERE start_date > ${to} ${byLeague("league_id")}) AS next_m,
        (SELECT MAX(starts_at)::date::text FROM fixtures WHERE ${UPCOMING(sql)} AND starts_at < ${from}::date ${byLeague("league_id")}) AS prev_f,
        (SELECT MIN(starts_at)::date::text FROM fixtures WHERE ${UPCOMING(sql)} AND starts_at >= ${to}::date + 1 ${byLeague("league_id")}) AS next_f`,
    sql<{ league_id: string; league_name: string }[]>`SELECT DISTINCT league_id, league_name FROM fixtures WHERE ${UPCOMING(sql)}`,
  ]);

  const liveShown = (await liveItems(sql, live, leagues)).filter((i) => !league || i.league.id === league);
  const items = [
    ...(await results(sql, matchRows, leagues)),
    ...liveShown.filter((i) => i.date >= from && i.date <= to),
    ...fixtureRows.map((f) => fixtureItem(f, leagues)),
  ];

  const liveDates = liveShown.map((i) => i.date);
  const pick = (dates: (string | null)[], fn: (a: string, b: string) => boolean) =>
    dates.filter((d): d is string => !!d).reduce<string | null>((a, b) => (a === null || fn(b, a) ? b : a), null);
  const prevDate = pick([bounds[0].prev_m, bounds[0].prev_f, ...liveDates.filter((d) => d < from)], (a, b) => a > b);
  const nextDate = pick([bounds[0].next_m, bounds[0].next_f, ...liveDates.filter((d) => d > to)], (a, b) => a < b);

  const allLeagues = [...leagues.values()];
  for (const f of fixtureLeagues) {
    if (!leagues.has(f.league_id)) allLeagues.push({ id: f.league_id, name: f.league_name, shortName: SHORT_NAMES[f.league_id] ?? f.league_name });
  }
  return { month, items, prevDate, nextDate, leagues: allLeagues };
}

export async function homeMatches(sql: Sql, live: MatchState[]): Promise<HomeMatches> {
  const leagues = await leagueMap(sql);
  const [recentRows, fixtureRows, liveList] = await Promise.all([
    sql<{ id: string; season_id: string; league_id: string }[]>`
      SELECT id, season_id, league_id FROM matches ORDER BY start_date DESC, match_number DESC NULLS LAST LIMIT 2`,
    sql<FixtureRow[]>`SELECT * FROM fixtures WHERE ${UPCOMING(sql)} ORDER BY starts_at LIMIT 2`,
    liveItems(sql, live, leagues),
  ]);
  return { recent: await results(sql, recentRows, leagues), live: liveList, upcoming: fixtureRows.map((f) => fixtureItem(f, leagues)) };
}
