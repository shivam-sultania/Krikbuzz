// Builds real Ball messages from the replayed final, the same way the MatchRoom simulator does.
import type { Ball, MatchState, Score } from "../../shared/live";
import { SIM_GAMES, buildBall, emptyScore } from "../src/cricket";

export function replayBalls(innings: 1 | 2 = 1, count = Infinity): Ball[] {
  const g = SIM_GAMES[0];
  const out: Ball[] = [];
  const scores: Score[] = [];
  let seq = 0;
  for (let i = 0; i < innings; i++) {
    const inn = g.innings[i];
    for (const d of inn.balls) {
      const ball: Ball = {
        ...buildBall({
          matchId: "demo", game: 1, innings: i + 1, battingTeam: inn.team,
          bowlingTeam: g.teams.find((t) => t !== inn.team) ?? "", delivery: d,
          before: scores[i] ?? emptyScore(), target: i === 1 ? scores[0].runs + 1 : null,
        }),
        seq: ++seq, ts: seq,
      };
      scores[i] = ball.score;
      out.push(ball);
    }
  }
  return out.filter((b) => b.innings <= innings).slice(0, count);
}

export const stateOf = (balls: Ball[]): MatchState => ({
  id: "demo", title: "Demo", status: "live",
  game: { number: 1, title: "Demo", firstSeq: 1, teams: SIM_GAMES[0].teams } as unknown as MatchState["game"],
  innings: [...new Set(balls.map((b) => b.innings))].map((n) => {
    const last = balls.filter((b) => b.innings === n).at(-1)!;
    return { innings: n, team: last.battingTeam, score: last.score };
  }),
  lastSeq: balls.at(-1)?.seq ?? 0,
  nextOver: null,
});
