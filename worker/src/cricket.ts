// Pure cricket logic: turns simulator deliveries into Ball messages and keeps the score.
import type { Ball, BallEvent, Bucket, Score } from "../../shared/live";
import games from "./sim/ipl-finals.json";

export interface SimDelivery {
  o: number;
  b: string;
  ns: string;
  bw: string;
  rb: number;
  re: number;
  x?: Partial<Record<"wides" | "noballs" | "byes" | "legbyes" | "penalty", number>>;
  w?: { k: string; p: string; f: string[] };
}

export interface SimGame {
  sourceId: string;
  title: string;
  season: string;
  date: string;
  venue: string;
  city: string | null;
  teams: string[];
  players: Record<string, string[]>;
  toss: string;
  result: string;
  playerOfMatch: string[];
  innings: { team: string; balls: SimDelivery[] }[];
}

export const SIM_GAMES = games as unknown as SimGame[];

export function emptyScore(): Score {
  return { runs: 0, wickets: 0, legalBalls: 0, overs: "0.0", runRate: 0 };
}

export function oversText(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

export function runRate(runs: number, legalBalls: number): number {
  return legalBalls ? Math.round((runs * 600) / legalBalls) / 100 : 0;
}

// Retirements are recorded as wickets in Cricsheet but don't count against the batting side.
const NOT_OUT_KINDS = new Set(["retired hurt", "retired not out"]);

function eventOf(d: SimDelivery): BallEvent {
  if (d.w && !NOT_OUT_KINDS.has(d.w.k)) return "wicket";
  if (d.x?.wides) return "wide";
  if (d.x?.noballs) return "noball";
  if (d.rb === 6) return "six";
  if (d.rb === 4) return "four";
  if (d.rb > 0) return "run";
  if (d.x?.byes) return "bye";
  if (d.x?.legbyes) return "legbye";
  return "dot";
}

/** Plain factual line for a delivery: the live fallback, and the facts given to the AI commentator. */
export const describeDelivery = (d: SimDelivery) => commentaryOf(d, eventOf(d), d.rb + d.re);

function commentaryOf(d: SimDelivery, event: BallEvent, total: number): string {
  const who = `${d.bw} to ${d.b}`;
  switch (event) {
    case "wicket": {
      const by = d.w!.f.length ? ` (${d.w!.f.join(", ")})` : "";
      return `${who}, OUT! ${d.w!.p} ${d.w!.k}${by}.`;
    }
    case "six": return `${who}, SIX!`;
    case "four": return `${who}, FOUR!`;
    case "wide": return `${who}, wide${total > 1 ? `, ${total} runs` : ""}.`;
    case "noball": return `${who}, no-ball, ${total} run${total === 1 ? "" : "s"}.`;
    case "bye": return `${who}, ${total} bye${total === 1 ? "" : "s"}.`;
    case "legbye": return `${who}, ${total} leg bye${total === 1 ? "" : "s"}.`;
    case "run": return `${who}, ${d.rb} run${d.rb === 1 ? "" : "s"}.`;
    default: return `${who}, no run.`;
  }
}

/** Applies one delivery to the innings score and returns the Ball message (without seq/ts). */
export function buildBall(args: {
  matchId: string;
  game: number;
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  delivery: SimDelivery;
  before: Score;
  target: number | null;
}): Omit<Ball, "seq" | "ts"> {
  const { delivery: d, before } = args;
  const legal = !d.x?.wides && !d.x?.noballs;
  const total = d.rb + d.re;
  const event = eventOf(d);
  const legalBalls = before.legalBalls + (legal ? 1 : 0);
  const runs = before.runs + total;
  const wickets = before.wickets + (event === "wicket" ? 1 : 0);
  const score: Score = { runs, wickets, legalBalls, overs: oversText(legalBalls), runRate: runRate(runs, legalBalls) };
  const legalInOver = legalBalls - d.o * 6;
  const ballsLeft = 120 - legalBalls;
  const requiredRunRate =
    args.target !== null && ballsLeft > 0 ? Math.round(((args.target - runs) * 600) / ballsLeft) / 100 : null;

  return {
    type: "ball",
    matchId: args.matchId,
    game: args.game,
    innings: args.innings,
    over: d.o,
    label: `${d.o}.${Math.max(legalInOver, 0)}`,
    legal,
    battingTeam: args.battingTeam,
    bowlingTeam: args.bowlingTeam,
    batter: d.b,
    nonStriker: d.ns,
    bowler: d.bw,
    runs: { batter: d.rb, extras: d.re, total },
    extras: d.x ?? null,
    wicket: d.w ? { kind: d.w.k, playerOut: d.w.p, fielders: d.w.f } : null,
    event,
    score,
    target: args.target,
    requiredRunRate,
    commentary: commentaryOf(d, event, total),
  };
}

export function bucketOf(runs: number): Bucket {
  return runs <= 5 ? "0-5" : runs <= 10 ? "6-10" : "11+";
}

/** 10 points for the right bucket, 3 for the adjacent one, else 0. */
export function pointsFor(predicted: Bucket, actual: Bucket): number {
  const order: Bucket[] = ["0-5", "6-10", "11+"];
  const diff = Math.abs(order.indexOf(predicted) - order.indexOf(actual));
  return diff === 0 ? 10 : diff === 1 ? 3 : 0;
}
