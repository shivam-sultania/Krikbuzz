// Upcoming fixtures from Sportmonks (free plan: BBL, T20Is, CSA T20), upserted into the fixtures table.
import type postgres from "postgres";

const API = "https://cricket.sportmonks.com/api/v2.0/fixtures";
const DAYS_AHEAD = 60;

// Provider league names mapped to our league ids, so filters and league cards line up.
const LEAGUES: Record<string, { id: string; name: string }> = {
  "Big Bash League": { id: "bbl", name: "Big Bash League" },
  "Indian Premier League": { id: "ipl", name: "Indian Premier League" },
  "Twenty20 International": { id: "t20i", name: "T20 internationals" },
  "CSA T20 Challenge": { id: "csat20", name: "CSA T20 Challenge" },
};

interface SmTeam { name: string; code: string }
interface SmFixture {
  id: number;
  starting_at: string;
  status: string;
  round: string | null;
  league?: { name: string };
  stage?: { name: string };
  localteam?: SmTeam;
  visitorteam?: SmTeam;
  venue?: { name: string; city: string | null };
}

const day = (d: Date) => d.toISOString().slice(0, 10);

/** Fetches fixtures starting in the next 60 days and upserts them; returns how many were stored. */
export async function syncFixtures(env: Env, sql: postgres.Sql): Promise<number> {
  if (!env.CRICKET_API_KEY) throw new Error("CRICKET_API_KEY is not set");
  const now = new Date();
  const until = new Date(now.getTime() + DAYS_AHEAD * 86_400_000);
  const url = `${API}?api_token=${env.CRICKET_API_KEY}&filter[starts_between]=${day(now)},${day(until)}&include=localteam,visitorteam,league,venue,stage&sort=starting_at`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Sportmonks fixtures failed: ${res.status}`);
  const body = (await res.json()) as { data?: SmFixture[] };

  const rows = (body.data ?? [])
    .filter((f) => f.localteam && f.visitorteam && f.league)
    .map((f) => {
      const league = LEAGUES[f.league!.name] ?? { id: f.league!.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name: f.league!.name };
      return {
        id: f.id, league_id: league.id, league_name: league.name, series: f.stage?.name ?? null, round: f.round,
        team1_name: f.localteam!.name, team1_code: f.localteam!.code, team2_name: f.visitorteam!.name, team2_code: f.visitorteam!.code,
        starts_at: f.starting_at, venue: f.venue?.name ?? null, city: f.venue?.city ?? null, status: f.status, updated_at: now.toISOString(),
      };
    });
  if (!rows.length) return 0;
  await sql`
    INSERT INTO fixtures ${sql(rows)}
    ON CONFLICT (id) DO UPDATE SET
      league_id = EXCLUDED.league_id, league_name = EXCLUDED.league_name, series = EXCLUDED.series, round = EXCLUDED.round,
      team1_name = EXCLUDED.team1_name, team1_code = EXCLUDED.team1_code, team2_name = EXCLUDED.team2_name, team2_code = EXCLUDED.team2_code,
      starts_at = EXCLUDED.starts_at, venue = EXCLUDED.venue, city = EXCLUDED.city, status = EXCLUDED.status, updated_at = EXCLUDED.updated_at`;
  return rows.length;
}
