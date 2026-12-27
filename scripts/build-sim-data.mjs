// Builds the demo simulator's match data from Cricsheet: node scripts/build-sim-data.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const SRC = "data/cricsheet/json";
const OUT = "worker/src/sim/ipl-finals.json";
// The IPL 2026 final; the historical import stops before this match so it never spoils the replay.
const FILES = ["1535465"];

function resultText(info) {
  const o = info.outcome;
  if (!o.winner) return o.result ?? "No result";
  const [unit, n] = Object.entries(o.by ?? {})[0] ?? [];
  return unit ? `${o.winner} won by ${n} ${n === 1 ? unit.replace(/s$/, "") : unit}` : `${o.winner} won`;
}

const games = FILES.map((id) => {
  const m = JSON.parse(readFileSync(`${SRC}/${id}.json`, "utf8"));
  const i = m.info;
  return {
    sourceId: id,
    title: `IPL ${i.dates[0].slice(0, 4)} Final`,
    season: i.dates[0].slice(0, 4),
    date: i.dates[0],
    venue: i.venue,
    city: i.city ?? null,
    teams: i.teams,
    players: i.players,
    toss: `${i.toss.winner} won the toss and chose to ${i.toss.decision}`,
    result: resultText(i),
    playerOfMatch: i.player_of_match ?? [],
    innings: m.innings
      .filter((inn) => !inn.super_over)
      .map((inn) => ({
        team: inn.team,
        balls: inn.overs.flatMap((o) =>
          o.deliveries.map((d) => {
            const w = d.wickets?.[0];
            return {
              o: o.over,
              b: d.batter,
              ns: d.non_striker,
              bw: d.bowler,
              rb: d.runs.batter,
              re: d.runs.extras,
              ...(d.extras ? { x: d.extras } : {}),
              ...(w ? { w: { k: w.kind, p: w.player_out, f: (w.fielders ?? []).map((f) => f.name).filter(Boolean) } } : {}),
            };
          }),
        ),
      })),
  };
});

mkdirSync("worker/src/sim", { recursive: true });
writeFileSync(OUT, JSON.stringify(games));
const balls = games.reduce((n, g) => n + g.innings.reduce((a, inn) => a + inn.balls.length, 0), 0);
console.log(`wrote ${OUT}: ${games.length} games, ${balls} deliveries`);
