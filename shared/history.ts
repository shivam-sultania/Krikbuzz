// Response types for the historical (Cricsheet) API.
import type { Ball } from "./live";

export interface TeamRef { id: number; name: string; shortName: string }

export interface SeasonRef {
  id: string;
  label: string;
  year: number;
  champion: TeamRef | null;
  inProgress: boolean;
}

/** A season as listed on its league's seasons page. */
export interface SeasonListItem extends SeasonRef {
  runnerUp: TeamRef | null;
  matches: number;
  startDate: string;
  endDate: string;
}

export interface League {
  id: string;
  name: string;
  shortName: string;
  format: "T20" | "ODI";
  kind: "franchise" | "international";
  seasons: SeasonListItem[];
}

export interface StandingRow {
  team: TeamRef;
  played: number;
  won: number;
  lost: number;
  noResult: number;
  points: number;
  nrr: number | null;
  form: ("W" | "L" | "N")[];
}

/** `key` is the raw group a match belongs to: its group letter/number, stage name, or "League". */
export interface StandingGroup { key: string; name: string; rows: StandingRow[] }

export interface InningsLine { inningsNo: number; team: TeamRef; runs: number; wickets: number; overs: string; superOver: boolean }

export interface MatchSummary {
  id: string;
  date: string;
  venue: string;
  city: string | null;
  team1: TeamRef;
  team2: TeamRef;
  winnerId: number | null;
  resultText: string;
  stage: string | null;
  group: string | null;
  matchNumber: number | null;
  isPlayoff: boolean;
  innings: InningsLine[];
}

/** Creative Commons photo from Wikimedia Commons; `credit` is author and licence, `page` the file page to credit. */
export interface PlayerPhoto { url: string; credit: string; page: string }

export interface PlayerLine { playerId: string; name: string; team: TeamRef; value: number; detail: string; photo?: PlayerPhoto | null }

export interface SeasonDetail {
  season: SeasonRef & { startDate: string; endDate: string; runnerUp: TeamRef | null };
  league: Omit<League, "seasons">;
  final: MatchSummary | null;
  playoffs: MatchSummary[];
  standings: StandingGroup[];
  totals: { matches: number; runs: number; wickets: number; sixes: number; fours: number };
  leaders: { runs: PlayerLine[]; wickets: PlayerLine[]; sixes: PlayerLine[] };
  records: { highestTotal: (InningsLine & { matchId: string; against: TeamRef }) | null; highestScore: PlayerLine & { matchId: string } | null; bestBowling: PlayerLine & { matchId: string } | null };
  notes: string[];
  /** Live match that completes this season (the demo replay of its final), if any. */
  liveMatchId: string | null;
  /** Live-played matches in this season where fans could predict; empty means no "My points" tab. */
  predictionMatchIds: string[];
}

export interface PlayerStats {
  runs: PlayerLine[];
  wickets: PlayerLine[];
  sixes: PlayerLine[];
  fours: PlayerLine[];
  strikeRate: PlayerLine[];
  economy: PlayerLine[];
  highestScores: (PlayerLine & { matchId: string })[];
  bestBowling: (PlayerLine & { matchId: string })[];
}

export interface TeamStatsRow {
  team: TeamRef;
  matches: number;
  avgScore: number;
  highest: number;
  lowest: number | null;
  runRate: number;
  economy: number;
  sixes: number;
  fours: number;
  powerplayRate: number;
  deathRate: number;
}

export interface SquadRow { playerId: string; name: string; matches: number; runs: number; wickets: number; photo?: PlayerPhoto | null }

export interface TeamInnings { matchId: string; runs: number; wickets: number; overs: string; against: TeamRef }
export interface TeamWin { matchId: string; against: TeamRef; margin: number }

/** One team's season, for the team page. */
export interface TeamSeason {
  season: SeasonRef & { runnerUp: TeamRef | null };
  league: Omit<League, "seasons">;
  team: TeamRef;
  played: number;
  won: number;
  lost: number;
  noResult: number;
  /** League or group-stage position; for World Cups, the latest stage the team played in. */
  standing: { group: string; position: number; teams: number; points: number; nrr: number | null } | null;
  /** e.g. "Champions", "Lost in Qualifier 2", "Finished 7th". */
  finish: string;
  matches: MatchSummary[];
  records: {
    highestTotal: TeamInnings | null;
    lowestTotal: TeamInnings | null;
    biggestWinByRuns: TeamWin | null;
    biggestWinByWickets: TeamWin | null;
    topScorer: PlayerLine | null;
    topWicketTaker: PlayerLine | null;
    mostSixes: PlayerLine | null;
    bestInnings: (PlayerLine & { matchId: string }) | null;
    bestBowling: (PlayerLine & { matchId: string }) | null;
  };
  squad: SquadRow[];
}

export interface BattingCardRow { playerId: string; name: string; runs: number; balls: number; fours: number; sixes: number; strikeRate: number; dismissal: string }
export interface BowlingCardRow { playerId: string; name: string; overs: string; maidens: number; runs: number; wickets: number; economy: number; dots: number; wides: number; noballs: number }

export interface InningsCard {
  inningsNo: number;
  team: TeamRef;
  runs: number;
  wickets: number;
  overs: string;
  superOver: boolean;
  target: number | null;
  extras: { total: number; wides: number; noballs: number; byes: number; legbyes: number; penalty: number };
  batting: BattingCardRow[];
  didNotBat: string[];
  bowling: BowlingCardRow[];
  fallOfWickets: { wicket: number; score: number; over: string; player: string }[];
  partnerships: { wicket: number; runs: number; balls: number; batters: [string, string] }[];
}

export interface HistoricalMatch {
  match: MatchSummary & {
    leagueId: string;
    leagueName: string;
    seasonId: string;
    seasonLabel: string;
    toss: string | null;
    playerOfMatch: string[];
    method: string | null;
  };
  innings: InningsCard[];
  balls: Ball[];
  /** Photos of this match's players who have one, by player id. */
  photos: Record<string, PlayerPhoto>;
}
