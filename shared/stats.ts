// Batting, bowling and over summaries derived from Ball messages (used by the Worker and the frontend).
import type { Ball } from "./live";

const BOWLER_WICKETS = new Set(["bowled", "caught", "caught and bowled", "lbw", "stumped", "hit wicket"]);
const NOT_OUT_KINDS = new Set(["retired hurt", "retired not out"]);

export interface BatterStats { name: string; team: string; runs: number; balls: number; fours: number; sixes: number; out: string | null }
export interface BowlerStats { name: string; team: string; wickets: number; runs: number; legal: number; overs: string; economy: number }

export const oversOf = (legal: number) => `${Math.floor(legal / 6)}.${legal % 6}`;

export function statsFrom(balls: Ball[]) {
  const bat = new Map<string, BatterStats>();
  const bowl = new Map<string, BowlerStats>();
  const batter = (name: string, team: string) => {
    let p = bat.get(name);
    if (!p) bat.set(name, (p = { name, team, runs: 0, balls: 0, fours: 0, sixes: 0, out: null }));
    return p;
  };
  for (const b of balls) {
    batter(b.nonStriker, b.battingTeam);
    const p = batter(b.batter, b.battingTeam);
    p.runs += b.runs.batter;
    if (!b.extras?.wides) p.balls++;
    if (b.event === "four") p.fours++;
    if (b.event === "six") p.sixes++;
    if (b.wicket && !NOT_OUT_KINDS.has(b.wicket.kind)) {
      const fielders = b.wicket.fielders.length ? ` (${b.wicket.fielders.join(", ")})` : "";
      batter(b.wicket.playerOut, b.battingTeam).out = `${b.wicket.kind}${fielders} b ${b.bowler}`;
    }

    let w = bowl.get(b.bowler);
    if (!w) bowl.set(b.bowler, (w = { name: b.bowler, team: b.bowlingTeam, wickets: 0, runs: 0, legal: 0, overs: "0.0", economy: 0 }));
    w.runs += b.runs.batter + (b.extras?.wides ?? 0) + (b.extras?.noballs ?? 0);
    if (b.legal) w.legal++;
    if (b.wicket && BOWLER_WICKETS.has(b.wicket.kind)) w.wickets++;
  }
  for (const w of bowl.values()) {
    w.overs = oversOf(w.legal);
    w.economy = w.legal ? Math.round((w.runs * 600) / w.legal) / 100 : 0;
  }
  return { batting: [...bat.values()], bowling: [...bowl.values()] };
}

export interface OverGroup {
  innings: number;
  over: number;
  bowler: string;
  battingTeam: string;
  batters: string[];
  balls: Ball[];
  runs: number;
  wickets: number;
  scoreAfter: string;
  complete: boolean;
}

/** Groups balls into overs, newest first. */
export function groupOvers(balls: Ball[]): OverGroup[] {
  const groups: OverGroup[] = [];
  for (const b of balls) {
    let g = groups.at(-1);
    if (!g || g.innings !== b.innings || g.over !== b.over) {
      g = { innings: b.innings, over: b.over, bowler: b.bowler, battingTeam: b.battingTeam, batters: [], balls: [], runs: 0, wickets: 0, scoreAfter: "", complete: false };
      groups.push(g);
    }
    g.balls.push(b);
    g.runs += b.runs.total;
    if (b.event === "wicket") g.wickets++;
    for (const n of [b.batter, b.nonStriker]) if (!g.batters.includes(n)) g.batters.push(n);
    g.scoreAfter = `${b.score.runs}/${b.score.wickets}`;
    g.complete = b.score.legalBalls % 6 === 0 && b.legal;
  }
  for (let i = 0; i < groups.length - 1; i++) groups[i].complete = true;
  return groups.reverse();
}
