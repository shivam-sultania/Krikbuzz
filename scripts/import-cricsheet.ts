// Imports the chosen Cricsheet competitions into Supabase (replacing any previous import): npx tsx scripts/import-cricsheet.ts
import "dotenv/config";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

const SRC = "data/cricsheet/json";
// History stops before the demo's replayed match (IPL 2026 final) so it can't spoil the live replay or predictions.
const CUTOFF_DATE = "2026-05-31";

const LEAGUES = [
  { id: "ipl", name: "Indian Premier League", shortName: "IPL", format: "T20", kind: "franchise", sortOrder: 1 },
  { id: "bbl", name: "Big Bash League", shortName: "BBL", format: "T20", kind: "franchise", sortOrder: 2 },
  { id: "t20wc", name: "ICC Men's T20 World Cup", shortName: "T20 World Cup", format: "T20", kind: "international", sortOrder: 3 },
  { id: "odiwc", name: "ICC Men's Cricket World Cup", shortName: "ODI World Cup", format: "ODI", kind: "international", sortOrder: 4 },
];

// Cricsheet event names (they changed over the years) → our league ids.
const EVENT_TO_LEAGUE: Record<string, { league: string; matchType: string }> = {
  "Indian Premier League": { league: "ipl", matchType: "T20" },
  "Big Bash League": { league: "bbl", matchType: "T20" },
  "ICC Men's T20 World Cup": { league: "t20wc", matchType: "T20" },
  "ICC World Twenty20": { league: "t20wc", matchType: "T20" },
  "World T20": { league: "t20wc", matchType: "T20" },
  "ICC Cricket World Cup": { league: "odiwc", matchType: "ODI" },
  "ICC World Cup": { league: "odiwc", matchType: "ODI" },
  "World Cup": { league: "odiwc", matchType: "ODI" },
};

// Old team name → current franchise name.
const FRANCHISE: Record<string, string> = {
  "Delhi Daredevils": "Delhi Capitals",
  "Kings XI Punjab": "Punjab Kings",
  "Royal Challengers Bangalore": "Royal Challengers Bengaluru",
  "Rising Pune Supergiants": "Rising Pune Supergiant",
};

const SHORT: Record<string, string> = {
  "Chennai Super Kings": "CSK", "Mumbai Indians": "MI", "Kolkata Knight Riders": "KKR", "Rajasthan Royals": "RR",
  "Royal Challengers Bangalore": "RCB", "Royal Challengers Bengaluru": "RCB", "Sunrisers Hyderabad": "SRH",
  "Delhi Daredevils": "DD", "Delhi Capitals": "DC", "Kings XI Punjab": "KXIP", "Punjab Kings": "PBKS",
  "Deccan Chargers": "DEC", "Gujarat Lions": "GL", "Gujarat Titans": "GT", "Lucknow Super Giants": "LSG",
  "Pune Warriors": "PWI", "Kochi Tuskers Kerala": "KTK", "Rising Pune Supergiant": "RPS", "Rising Pune Supergiants": "RPS",
  "Adelaide Strikers": "STR", "Brisbane Heat": "HEA", "Hobart Hurricanes": "HUR", "Melbourne Renegades": "REN",
  "Melbourne Stars": "STA", "Perth Scorchers": "SCO", "Sydney Sixers": "SIX", "Sydney Thunder": "THU",
  Australia: "AUS", Bangladesh: "BAN", Bermuda: "BER", Canada: "CAN", England: "ENG", India: "IND", Ireland: "IRE",
  Kenya: "KEN", Namibia: "NAM", Netherlands: "NED", "New Zealand": "NZ", Pakistan: "PAK", Scotland: "SCO",
  "South Africa": "SA", "Sri Lanka": "SL", "United Arab Emirates": "UAE", "West Indies": "WI", Zimbabwe: "ZIM",
  "Hong Kong": "HK", Italy: "ITA", Nepal: "NEP", Oman: "OMA", "Papua New Guinea": "PNG", Uganda: "UGA",
  "United States of America": "USA",
};

const PLAYOFF_STAGES = new Set([
  "Final", "Semi Final", "Qualifier 1", "Qualifier 2", "Qualifier", "Eliminator", "Elimination Final",
  "3rd Place Play-Off", "Knockout", "Challenger", "Quarter Final",
]);
const BOWLER_WICKETS = new Set(["bowled", "caught", "caught and bowled", "lbw", "stumped", "hit wicket"]);
const NOT_OUT_KINDS = new Set(["retired hurt", "retired not out"]);

// ---------- Cricsheet JSON types (only what we read) ----------
interface CsDelivery {
  batter: string; bowler: string; non_striker: string;
  runs: { batter: number; extras: number; total: number };
  extras?: Partial<Record<"wides" | "noballs" | "byes" | "legbyes" | "penalty", number>>;
  wickets?: { kind: string; player_out: string; fielders?: { name?: string }[] }[];
}
interface CsInnings { team: string; overs?: { over: number; deliveries: CsDelivery[] }[]; super_over?: boolean; target?: { runs?: number; overs?: number } }
interface CsMatch {
  info: {
    dates: string[]; season: string | number; gender: string; match_type: string; overs?: number;
    event?: { name?: string; stage?: string; group?: string | number; match_number?: number };
    teams: string[]; venue: string; city?: string;
    toss: { winner: string; decision: string };
    outcome: { winner?: string; result?: string; by?: { runs?: number; wickets?: number }; method?: string; eliminator?: string; bowl_out?: string };
    player_of_match?: string[];
    players: Record<string, string[]>;
    registry: { people: Record<string, string> };
  };
  innings: CsInnings[];
}

function seasonOf(league: string, m: CsMatch) {
  const date = m.info.dates[0];
  if (league === "bbl") {
    const s = String(m.info.season); // e.g. 2023/24
    return { id: `bbl-${s.replace("/", "-")}`, label: s, year: Number(s.slice(0, 4)) };
  }
  const y = date.slice(0, 4);
  return { id: `${league}-${y}`, label: y, year: Number(y) };
}

function resultText(m: CsMatch): string {
  const o = m.info.outcome;
  if (o.result === "no result") return "No result";
  if (o.result === "tie") {
    if (o.eliminator) return `Match tied; ${o.eliminator} won the super over`;
    if (o.bowl_out) return `Match tied; ${o.bowl_out} won the bowl-out`;
    return "Match tied";
  }
  if (!o.winner) return o.result ?? "No result";
  const by = o.by ?? {};
  const margin = by.runs !== undefined ? `${by.runs} run${by.runs === 1 ? "" : "s"}` : by.wickets !== undefined ? `${by.wickets} wicket${by.wickets === 1 ? "" : "s"}` : "";
  return `${o.winner} won${margin ? ` by ${margin}` : ""}${o.method ? ` (${o.method})` : ""}`;
}

async function main() {
  const sql = postgres(process.env.DATABASE_URL_DIRECT!, { max: 1, onnotice: () => {} });

  // ---------- read & filter ----------
  const files = readdirSync(SRC).filter((f) => f.endsWith(".json"));
  const chosen: { id: string; league: string; m: CsMatch }[] = [];
  for (const f of files) {
    const text = readFileSync(join(SRC, f), "utf8");
    const nameMatch = /"event":\s*\{[^}]*"name":\s*"([^"]+)"/.exec(text);
    const map = nameMatch && EVENT_TO_LEAGUE[nameMatch[1]];
    if (!map) continue;
    const m = JSON.parse(text) as CsMatch;
    if (m.info.gender !== "male" || m.info.match_type !== map.matchType) continue;
    if (m.info.dates[0] >= CUTOFF_DATE) continue;
    chosen.push({ id: f.replace(".json", ""), league: map.league, m });
  }
  console.log(`selected ${chosen.length} matches`);

  // ---------- build rows ----------
  const teamNames = new Set<string>();
  const players = new Map<string, string>();
  const seasons = new Map<string, { id: string; leagueId: string; label: string; year: number; startDate: string; endDate: string }>();
  for (const { league, m } of chosen) {
    m.info.teams.forEach((t) => teamNames.add(t));
    for (const [name, id] of Object.entries(m.info.registry.people)) players.set(id, name);
    const s = seasonOf(league, m);
    const d = m.info.dates[0];
    const cur = seasons.get(s.id);
    if (!cur) seasons.set(s.id, { ...s, leagueId: league, startDate: d, endDate: m.info.dates.at(-1)! });
    else {
      if (d < cur.startDate) cur.startDate = d;
      if (m.info.dates.at(-1)! > cur.endDate) cur.endDate = m.info.dates.at(-1)!;
    }
  }

  await sql.begin(async (tx) => {
    await tx`TRUNCATE leagues, teams, seasons, players, matches, match_players, innings, deliveries, batting, bowling RESTART IDENTITY CASCADE`;
    await tx`INSERT INTO leagues ${tx(LEAGUES.map((l) => ({ id: l.id, name: l.name, short_name: l.shortName, format: l.format, kind: l.kind, sort_order: l.sortOrder })))}`;

    const teamRows = [...teamNames].sort().map((name) => ({
      name,
      short_name: SHORT[name] ?? name.split(" ").map((w) => w[0]).join("").toUpperCase(),
      franchise: FRANCHISE[name] ?? name,
    }));
    const inserted = await tx<{ id: number; name: string }[]>`INSERT INTO teams ${tx(teamRows)} RETURNING id, name`;
    const teamId = new Map(inserted.map((t) => [t.name, t.id]));
    const tid = (name: string) => teamId.get(name)!;

    await insertChunks(tx, "players", [...players].map(([id, name]) => ({ id, name })));
    await tx`INSERT INTO seasons ${tx([...seasons.values()].map((s) => ({ id: s.id, league_id: s.leagueId, label: s.label, year: s.year, start_date: s.startDate, end_date: s.endDate })))}`;

    const matchRows: Record<string, unknown>[] = [];
    const matchPlayerRows: Record<string, unknown>[] = [];
    const inningsRows: Record<string, unknown>[] = [];
    const deliveryRows: Record<string, unknown>[] = [];
    const battingRows: Record<string, unknown>[] = [];
    const bowlingRows: Record<string, unknown>[] = [];

    for (const { id, league, m } of chosen) {
      const i = m.info;
      const reg = i.registry.people;
      const pid = (name: string) => reg[name];
      const o = i.outcome;
      const stage = i.event?.stage ?? null;
      const winner = o.winner ?? o.eliminator ?? o.bowl_out ?? null;
      matchRows.push({
        id, league_id: league, season_id: seasonOf(league, m).id, start_date: i.dates[0], venue: i.venue, city: i.city ?? null,
        team1_id: tid(i.teams[0]), team2_id: tid(i.teams[1]),
        toss_winner_id: i.toss?.winner ? tid(i.toss.winner) : null, toss_decision: i.toss?.decision ?? null,
        winner_id: winner ? tid(winner) : null,
        result: o.result === "no result" ? "no result" : o.result === "tie" ? "tie" : "win",
        win_by_runs: o.by?.runs ?? null, win_by_wickets: o.by?.wickets ?? null, method: o.method ?? null,
        decided_by: o.eliminator ? "super over" : o.bowl_out ? "bowl out" : null,
        result_text: resultText(m), stage, group_name: i.event?.group !== undefined ? String(i.event.group) : null,
        match_number: i.event?.match_number ?? null, is_playoff: stage !== null && PLAYOFF_STAGES.has(stage),
        overs_limit: i.overs ?? (i.match_type === "ODI" ? 50 : 20), player_of_match: i.player_of_match ?? [],
      });
      for (const [team, names] of Object.entries(i.players)) {
        for (const n of names) if (pid(n)) matchPlayerRows.push({ match_id: id, team_id: tid(team), player_id: pid(n) });
      }

      m.innings.forEach((inn, k) => {
        const inningsNo = k + 1;
        const bowlingTeam = i.teams.find((t) => t !== inn.team)!;
        let runs = 0, wickets = 0, legal = 0, idx = 0;
        const bat = new Map<string, { position: number; runs: number; balls: number; fours: number; sixes: number; outKind: string | null; bowlerId: string | null; fielders: string[] | null }>();
        const bowl = new Map<string, { legal: number; runs: number; wickets: number; dots: number; wides: number; noballs: number; overRuns: Map<number, { runs: number; legal: number }> }>();
        const batter = (name: string) => {
          let b = bat.get(name);
          if (!b) bat.set(name, (b = { position: bat.size + 1, runs: 0, balls: 0, fours: 0, sixes: 0, outKind: null, bowlerId: null, fielders: null }));
          return b;
        };

        for (const ov of inn.overs ?? []) {
          for (const d of ov.deliveries) {
            const x = d.extras ?? {};
            const isLegal = !x.wides && !x.noballs;
            const w = d.wickets?.[0];
            runs += d.runs.total;
            if (isLegal) legal++;
            batter(d.batter);
            batter(d.non_striker);
            const b = batter(d.batter);
            b.runs += d.runs.batter;
            if (!x.wides) b.balls++;
            if (d.runs.batter === 4) b.fours++;
            if (d.runs.batter === 6) b.sixes++;

            let bw = bowl.get(d.bowler);
            if (!bw) bowl.set(d.bowler, (bw = { legal: 0, runs: 0, wickets: 0, dots: 0, wides: 0, noballs: 0, overRuns: new Map() }));
            const conceded = d.runs.batter + (x.wides ?? 0) + (x.noballs ?? 0);
            bw.runs += conceded;
            bw.wides += x.wides ?? 0;
            bw.noballs += x.noballs ?? 0;
            if (isLegal) bw.legal++;
            if (isLegal && d.runs.total === 0) bw.dots++;
            const orun = bw.overRuns.get(ov.over) ?? { runs: 0, legal: 0 };
            orun.runs += conceded;
            if (isLegal) orun.legal++;
            bw.overRuns.set(ov.over, orun);

            for (const wk of d.wickets ?? []) {
              if (NOT_OUT_KINDS.has(wk.kind)) continue;
              wickets++;
              const out = batter(wk.player_out);
              out.outKind = wk.kind;
              out.bowlerId = BOWLER_WICKETS.has(wk.kind) ? pid(d.bowler) : null;
              out.fielders = (wk.fielders ?? []).map((f) => f.name).filter((n): n is string => !!n);
              if (BOWLER_WICKETS.has(wk.kind)) bw.wickets++;
            }

            deliveryRows.push({
              match_id: id, innings_no: inningsNo, idx: idx++, over: ov.over,
              batter_id: pid(d.batter), non_striker_id: pid(d.non_striker), bowler_id: pid(d.bowler),
              runs_batter: d.runs.batter, runs_extras: d.runs.extras,
              wides: x.wides ?? 0, noballs: x.noballs ?? 0, byes: x.byes ?? 0, legbyes: x.legbyes ?? 0, penalty: x.penalty ?? 0,
              wicket_kind: w?.kind ?? null, player_out_id: w ? pid(w.player_out) : null,
              fielders: w?.fielders?.length ? w.fielders.map((f) => f.name).filter(Boolean) : null,
            });
          }
        }

        inningsRows.push({
          match_id: id, innings_no: inningsNo, batting_team_id: tid(inn.team), bowling_team_id: tid(bowlingTeam),
          runs, wickets, legal_balls: legal, all_out: wickets >= 10, // squads can list 12 (impact player), so count wickets, not players
          target_runs: inn.target?.runs ?? null, target_overs: inn.target?.overs !== undefined ? Math.round(inn.target.overs) : null,
          super_over: !!inn.super_over,
        });
        for (const [name, b] of bat) {
          if (!pid(name)) continue;
          battingRows.push({
            match_id: id, innings_no: inningsNo, player_id: pid(name), team_id: tid(inn.team), position: b.position,
            runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes, out_kind: b.outKind, bowler_id: b.bowlerId, fielders: b.fielders,
          });
        }
        for (const [name, bw] of bowl) {
          if (!pid(name)) continue;
          const maidens = [...bw.overRuns.values()].filter((o) => o.legal === 6 && o.runs === 0).length;
          bowlingRows.push({
            match_id: id, innings_no: inningsNo, player_id: pid(name), team_id: tid(bowlingTeam),
            legal_balls: bw.legal, runs: bw.runs, wickets: bw.wickets, maidens, dots: bw.dots, wides: bw.wides, noballs: bw.noballs,
          });
        }
      });
    }

    await insertChunks(tx, "matches", matchRows);
    await insertChunks(tx, "match_players", matchPlayerRows);
    await insertChunks(tx, "innings", inningsRows);
    await insertChunks(tx, "batting", battingRows);
    await insertChunks(tx, "bowling", bowlingRows);
    await insertChunks(tx, "deliveries", deliveryRows);

    // Champion and runner-up from each season's final.
    await tx`
      UPDATE seasons s SET champion_id = m.winner_id,
        runner_up_id = CASE WHEN m.winner_id = m.team1_id THEN m.team2_id ELSE m.team1_id END
      FROM matches m
      WHERE m.season_id = s.id AND m.stage = 'Final' AND m.winner_id IS NOT NULL`;
  });

  const counts = await sql`
    SELECT (SELECT count(*) FROM matches) AS matches, (SELECT count(*) FROM deliveries) AS deliveries,
           (SELECT count(*) FROM players) AS players, (SELECT count(*) FROM seasons) AS seasons,
           pg_size_pretty(pg_database_size(current_database())) AS db_size`;
  console.log(counts[0]);
  await sql.end();
}

async function insertChunks(tx: postgres.TransactionSql, table: string, rows: Record<string, unknown>[]) {
  // Postgres allows at most 65,535 parameters per query.
  const size = Math.floor(60000 / Math.max(Object.keys(rows[0] ?? {}).length, 1));
  for (let i = 0; i < rows.length; i += size) {
    await tx`INSERT INTO ${tx(table)} ${tx(rows.slice(i, i + size))}`;
  }
  console.log(`  ${table}: ${rows.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
