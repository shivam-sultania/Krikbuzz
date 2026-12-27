// Drizzle table definitions; run `npm run db:generate` after changing them.
import {
  boolean, date, index, integer, pgEnum, pgTable, primaryKey, serial, smallint, text, timestamp, uuid,
} from "drizzle-orm/pg-core";

export const userRole = pgEnum("user_role", ["fan", "admin"]);

// Passwords are hashed in Postgres with pgcrypto's bcrypt (extensions.crypt), never in app code.
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: userRole("role").notNull().default("fan"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

// ---------- Historical data, imported from Cricsheet by scripts/import-cricsheet.ts ----------

export const leagues = pgTable("leagues", {
  id: text("id").primaryKey(), // ipl, bbl, t20wc, odiwc
  name: text("name").notNull(),
  shortName: text("short_name").notNull(),
  format: text("format").notNull(), // T20 | ODI
  kind: text("kind").notNull(), // franchise | international
  sortOrder: smallint("sort_order").notNull(),
}).enableRLS();

export const teams = pgTable("teams", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  shortName: text("short_name").notNull(),
  // Current name of the franchise, so renamed teams (e.g. Delhi Daredevils → Delhi Capitals) share all-time records.
  franchise: text("franchise").notNull(),
}).enableRLS();

export const seasons = pgTable("seasons", {
  id: text("id").primaryKey(), // e.g. ipl-2024, bbl-2023-24
  leagueId: text("league_id").notNull().references(() => leagues.id),
  label: text("label").notNull(), // 2024, 2023/24
  year: smallint("year").notNull(), // start year, for sorting
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  championId: integer("champion_id").references(() => teams.id),
  runnerUpId: integer("runner_up_id").references(() => teams.id),
}, (t) => [index("seasons_league_idx").on(t.leagueId)]).enableRLS();

export const players = pgTable("players", {
  id: text("id").primaryKey(), // Cricsheet registry id
  name: text("name").notNull(),
  // Wikimedia Commons photo found via Wikidata (scripts/player-photos.ts); credit = author and licence.
  photoUrl: text("photo_url"),
  photoCredit: text("photo_credit"),
  photoPage: text("photo_page"),
}).enableRLS();

export const matches = pgTable("matches", {
  id: text("id").primaryKey(), // Cricsheet match id
  leagueId: text("league_id").notNull().references(() => leagues.id),
  seasonId: text("season_id").notNull().references(() => seasons.id),
  startDate: date("start_date").notNull(),
  venue: text("venue").notNull(),
  city: text("city"),
  team1Id: integer("team1_id").notNull().references(() => teams.id),
  team2Id: integer("team2_id").notNull().references(() => teams.id),
  tossWinnerId: integer("toss_winner_id").references(() => teams.id),
  tossDecision: text("toss_decision"),
  winnerId: integer("winner_id").references(() => teams.id), // includes super-over / bowl-out winners
  result: text("result").notNull(), // win | tie | no result
  winByRuns: smallint("win_by_runs"),
  winByWickets: smallint("win_by_wickets"),
  method: text("method"), // D/L etc.
  decidedBy: text("decided_by"), // super over | bowl out, when a tie was broken
  resultText: text("result_text").notNull(),
  stage: text("stage"), // Final, Qualifier 1, Semi Final… null for league/group games
  groupName: text("group_name"),
  matchNumber: smallint("match_number"),
  isPlayoff: boolean("is_playoff").notNull(),
  oversLimit: smallint("overs_limit").notNull(),
  playerOfMatch: text("player_of_match").array().notNull(),
}, (t) => [index("matches_season_idx").on(t.seasonId, t.startDate)]).enableRLS();

export const matchPlayers = pgTable("match_players", {
  matchId: text("match_id").notNull().references(() => matches.id, { onDelete: "cascade" }),
  teamId: integer("team_id").notNull().references(() => teams.id),
  playerId: text("player_id").notNull().references(() => players.id),
}, (t) => [primaryKey({ columns: [t.matchId, t.playerId] }), index("match_players_player_idx").on(t.playerId)]).enableRLS();

export const innings = pgTable("innings", {
  matchId: text("match_id").notNull().references(() => matches.id, { onDelete: "cascade" }),
  inningsNo: smallint("innings_no").notNull(), // 3+ are super overs
  battingTeamId: integer("batting_team_id").notNull().references(() => teams.id),
  bowlingTeamId: integer("bowling_team_id").notNull().references(() => teams.id),
  runs: smallint("runs").notNull(),
  wickets: smallint("wickets").notNull(),
  legalBalls: smallint("legal_balls").notNull(),
  allOut: boolean("all_out").notNull(),
  targetRuns: smallint("target_runs"),
  targetOvers: smallint("target_overs"), // revised overs in rain-affected chases
  superOver: boolean("super_over").notNull(),
}, (t) => [primaryKey({ columns: [t.matchId, t.inningsNo] })]).enableRLS();

export const deliveries = pgTable("deliveries", {
  matchId: text("match_id").notNull().references(() => matches.id, { onDelete: "cascade" }),
  inningsNo: smallint("innings_no").notNull(),
  idx: smallint("idx").notNull(), // order within the innings
  over: smallint("over").notNull(), // 0-based
  batterId: text("batter_id").notNull(),
  nonStrikerId: text("non_striker_id").notNull(),
  bowlerId: text("bowler_id").notNull(),
  runsBatter: smallint("runs_batter").notNull(),
  runsExtras: smallint("runs_extras").notNull(),
  wides: smallint("wides").notNull(),
  noballs: smallint("noballs").notNull(),
  byes: smallint("byes").notNull(),
  legbyes: smallint("legbyes").notNull(),
  penalty: smallint("penalty").notNull(),
  wicketKind: text("wicket_kind"),
  playerOutId: text("player_out_id"),
  fielders: text("fielders").array(),
}, (t) => [primaryKey({ columns: [t.matchId, t.inningsNo, t.idx] })]).enableRLS();

// Per-innings batting and bowling lines, derived from deliveries at import time for fast stats.
export const batting = pgTable("batting", {
  matchId: text("match_id").notNull().references(() => matches.id, { onDelete: "cascade" }),
  inningsNo: smallint("innings_no").notNull(),
  playerId: text("player_id").notNull().references(() => players.id),
  teamId: integer("team_id").notNull().references(() => teams.id),
  position: smallint("position").notNull(),
  runs: smallint("runs").notNull(),
  balls: smallint("balls").notNull(),
  fours: smallint("fours").notNull(),
  sixes: smallint("sixes").notNull(),
  outKind: text("out_kind"), // null = not out
  bowlerId: text("bowler_id"),
  fielders: text("fielders").array(),
}, (t) => [primaryKey({ columns: [t.matchId, t.inningsNo, t.playerId] }), index("batting_player_idx").on(t.playerId)]).enableRLS();

export const bowling = pgTable("bowling", {
  matchId: text("match_id").notNull().references(() => matches.id, { onDelete: "cascade" }),
  inningsNo: smallint("innings_no").notNull(),
  playerId: text("player_id").notNull().references(() => players.id),
  teamId: integer("team_id").notNull().references(() => teams.id),
  legalBalls: smallint("legal_balls").notNull(),
  runs: smallint("runs").notNull(),
  wickets: smallint("wickets").notNull(),
  maidens: smallint("maidens").notNull(),
  dots: smallint("dots").notNull(),
  wides: smallint("wides").notNull(),
  noballs: smallint("noballs").notNull(),
}, (t) => [primaryKey({ columns: [t.matchId, t.inningsNo, t.playerId] }), index("bowling_player_idx").on(t.playerId)]).enableRLS();

// Upcoming fixtures from the live data provider (Sportmonks), synced by the Worker's cron.
export const fixtures = pgTable("fixtures", {
  id: integer("id").primaryKey(), // provider fixture id
  leagueId: text("league_id").notNull(), // our league id (bbl, ipl…) or the provider's competition (t20i)
  leagueName: text("league_name").notNull(),
  series: text("series"), // stage or tour, e.g. "Regular Season", "Sri Lanka tour of India"
  round: text("round"), // e.g. "12th Match", "1st T20I"
  team1Name: text("team1_name").notNull(),
  team1Code: text("team1_code").notNull(),
  team2Name: text("team2_name").notNull(),
  team2Code: text("team2_code").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  venue: text("venue"),
  city: text("city"),
  status: text("status").notNull(), // provider status: NS = not started
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("fixtures_starts_idx").on(t.startsAt)]).enableRLS();
