// Types shared by the Worker (API + WebSocket hub) and the frontend.

export type BallEvent = "dot" | "run" | "four" | "six" | "wide" | "noball" | "bye" | "legbye" | "wicket";

export interface Score {
  runs: number;
  wickets: number;
  legalBalls: number;
  /** Overs as cricket notation, e.g. "12.3" (legal balls only). */
  overs: string;
  runRate: number;
}

export interface Ball {
  type: "ball";
  seq: number;
  matchId: string;
  /** Which replayed game of the demo loop this ball belongs to (starts at 1). */
  game: number;
  innings: number;
  /** 0-based over number: over 12 is shown as 12.1 … 12.6. */
  over: number;
  /** Ball label such as "12.3"; extras keep the previous legal count. */
  label: string;
  legal: boolean;
  battingTeam: string;
  bowlingTeam: string;
  batter: string;
  nonStriker: string;
  bowler: string;
  runs: { batter: number; extras: number; total: number };
  extras: Partial<Record<"wides" | "noballs" | "byes" | "legbyes" | "penalty", number>> | null;
  wicket: { kind: string; playerOut: string; fielders: string[] } | null;
  event: BallEvent;
  score: Score;
  target: number | null;
  requiredRunRate: number | null;
  commentary: string | null;
  /** True when `commentary` was written by the AI commentator (otherwise it's the plain factual line). */
  aiCommentary?: boolean;
  ts: number;
}

export type Bucket = "0-5" | "6-10" | "11+";
export const BUCKETS: Bucket[] = ["0-5", "6-10", "11+"];

export interface GameInfo {
  number: number;
  title: string;
  season: string;
  date: string;
  venue: string;
  city: string | null;
  teams: string[];
  toss: string;
  /** Set once the game's last ball has been bowled. */
  result: string | null;
  firstSeq: number;
}

export interface InningsSummary {
  innings: number;
  team: string;
  score: Score;
}

export interface MatchState {
  id: string;
  title: string;
  status: "live" | "finished";
  game: GameInfo;
  innings: InningsSummary[];
  lastSeq: number;
  /** The next over fans can predict. */
  nextOver: { game: number; innings: number; over: number } | null;
}

export interface ChatMessage {
  type: "chat";
  id: number;
  userId: string;
  name: string;
  text: string;
  ts: number;
}

export interface LeaderboardEntry {
  userId: string;
  name: string;
  points: number;
  predictions: number;
  exact: number;
}

export interface OverSummary {
  type: "over_summary";
  game: number;
  innings: number;
  over: number;
  runs: number;
  wickets: number;
  bucket: Bucket;
  /** The next over open for predictions after this one. */
  next: MatchState["nextOver"];
}

export type ServerMessage =
  | Ball
  | ChatMessage
  | OverSummary
  | { type: "leaderboard"; entries: LeaderboardEntry[] }
  | { type: "game_start"; game: GameInfo }
  /** Sent whenever the over open for predictions changes: when an over starts, and when a new game begins. */
  | { type: "next_over"; next: MatchState["nextOver"] }
  | InningsSummaryMessage
  /** AI commentary that arrived after its ball was sent (the feed never waits for the AI). */
  | { type: "commentary"; seq: number; game: number; text: string }
  /** `hub` names the WebSocket hub instance serving this client when the hub is scaled out over Redis. */
  | { type: "synced"; lastSeq: number; hub?: string };

/** Sent when an innings ends: a short AI summary with 3 highlights (rule-based if the AI is unavailable). */
export interface InningsSummaryMessage {
  type: "innings_summary";
  game: number;
  innings: number;
  team: string;
  score: string;
  summary: string;
  highlights: string[];
  source: "ai" | "rules";
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: "fan" | "admin";
}

/** One of a fan's over predictions, with the over's runs once it has been bowled. */
export interface PredictionLine {
  innings: number;
  over: number;
  bucket: Bucket;
  points: number | null;
  runs: number | null;
}

/** Points totals; `pending` predictions are for overs not finished yet. */
export interface PointsTally {
  points: number;
  predictions: number;
  pending: number;
  exact: number;
  close: number;
  missed: number;
  /** Rank among fans with at least one scored prediction; ties share a rank. */
  rank: number | null;
  players: number;
}

/** A fan's points in one live-played game. */
export interface FanGame extends PointsTally {
  matchId: string;
  game: number;
  title: string;
  startedAt: number | null;
  live: boolean;
  overs: PredictionLine[];
}

/** A fan's prediction points across a league season's live-played games, newest game first. */
export interface FanSeason extends PointsTally {
  seasonId: string;
  games: FanGame[];
}
