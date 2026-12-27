CREATE TABLE "batting" (
	"match_id" text NOT NULL,
	"innings_no" smallint NOT NULL,
	"player_id" text NOT NULL,
	"team_id" integer NOT NULL,
	"position" smallint NOT NULL,
	"runs" smallint NOT NULL,
	"balls" smallint NOT NULL,
	"fours" smallint NOT NULL,
	"sixes" smallint NOT NULL,
	"out_kind" text,
	"bowler_id" text,
	"fielders" text[],
	CONSTRAINT "batting_match_id_innings_no_player_id_pk" PRIMARY KEY("match_id","innings_no","player_id")
);
--> statement-breakpoint
ALTER TABLE "batting" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "bowling" (
	"match_id" text NOT NULL,
	"innings_no" smallint NOT NULL,
	"player_id" text NOT NULL,
	"team_id" integer NOT NULL,
	"legal_balls" smallint NOT NULL,
	"runs" smallint NOT NULL,
	"wickets" smallint NOT NULL,
	"maidens" smallint NOT NULL,
	"dots" smallint NOT NULL,
	"wides" smallint NOT NULL,
	"noballs" smallint NOT NULL,
	CONSTRAINT "bowling_match_id_innings_no_player_id_pk" PRIMARY KEY("match_id","innings_no","player_id")
);
--> statement-breakpoint
ALTER TABLE "bowling" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "deliveries" (
	"match_id" text NOT NULL,
	"innings_no" smallint NOT NULL,
	"idx" smallint NOT NULL,
	"over" smallint NOT NULL,
	"batter_id" text NOT NULL,
	"non_striker_id" text NOT NULL,
	"bowler_id" text NOT NULL,
	"runs_batter" smallint NOT NULL,
	"runs_extras" smallint NOT NULL,
	"wides" smallint NOT NULL,
	"noballs" smallint NOT NULL,
	"byes" smallint NOT NULL,
	"legbyes" smallint NOT NULL,
	"penalty" smallint NOT NULL,
	"wicket_kind" text,
	"player_out_id" text,
	"fielders" text[],
	CONSTRAINT "deliveries_match_id_innings_no_idx_pk" PRIMARY KEY("match_id","innings_no","idx")
);
--> statement-breakpoint
ALTER TABLE "deliveries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "innings" (
	"match_id" text NOT NULL,
	"innings_no" smallint NOT NULL,
	"batting_team_id" integer NOT NULL,
	"bowling_team_id" integer NOT NULL,
	"runs" smallint NOT NULL,
	"wickets" smallint NOT NULL,
	"legal_balls" smallint NOT NULL,
	"all_out" boolean NOT NULL,
	"target_runs" smallint,
	"target_overs" smallint,
	"super_over" boolean NOT NULL,
	CONSTRAINT "innings_match_id_innings_no_pk" PRIMARY KEY("match_id","innings_no")
);
--> statement-breakpoint
ALTER TABLE "innings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "leagues" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"short_name" text NOT NULL,
	"format" text NOT NULL,
	"kind" text NOT NULL,
	"sort_order" smallint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "leagues" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "match_players" (
	"match_id" text NOT NULL,
	"team_id" integer NOT NULL,
	"player_id" text NOT NULL,
	CONSTRAINT "match_players_match_id_player_id_pk" PRIMARY KEY("match_id","player_id")
);
--> statement-breakpoint
ALTER TABLE "match_players" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "matches" (
	"id" text PRIMARY KEY NOT NULL,
	"league_id" text NOT NULL,
	"season_id" text NOT NULL,
	"start_date" date NOT NULL,
	"venue" text NOT NULL,
	"city" text,
	"team1_id" integer NOT NULL,
	"team2_id" integer NOT NULL,
	"toss_winner_id" integer,
	"toss_decision" text,
	"winner_id" integer,
	"result" text NOT NULL,
	"win_by_runs" smallint,
	"win_by_wickets" smallint,
	"method" text,
	"decided_by" text,
	"result_text" text NOT NULL,
	"stage" text,
	"group_name" text,
	"match_number" smallint,
	"is_playoff" boolean NOT NULL,
	"overs_limit" smallint NOT NULL,
	"player_of_match" text[] NOT NULL
);
--> statement-breakpoint
ALTER TABLE "matches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "players" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "players" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "seasons" (
	"id" text PRIMARY KEY NOT NULL,
	"league_id" text NOT NULL,
	"label" text NOT NULL,
	"year" smallint NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"champion_id" integer,
	"runner_up_id" integer
);
--> statement-breakpoint
ALTER TABLE "seasons" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "teams" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"short_name" text NOT NULL,
	"franchise" text NOT NULL,
	CONSTRAINT "teams_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "teams" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "batting" ADD CONSTRAINT "batting_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batting" ADD CONSTRAINT "batting_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batting" ADD CONSTRAINT "batting_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bowling" ADD CONSTRAINT "bowling_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bowling" ADD CONSTRAINT "bowling_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bowling" ADD CONSTRAINT "bowling_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "innings_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "innings_batting_team_id_teams_id_fk" FOREIGN KEY ("batting_team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "innings_bowling_team_id_teams_id_fk" FOREIGN KEY ("bowling_team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_league_id_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."leagues"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_team1_id_teams_id_fk" FOREIGN KEY ("team1_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_team2_id_teams_id_fk" FOREIGN KEY ("team2_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_toss_winner_id_teams_id_fk" FOREIGN KEY ("toss_winner_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_winner_id_teams_id_fk" FOREIGN KEY ("winner_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seasons" ADD CONSTRAINT "seasons_league_id_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."leagues"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seasons" ADD CONSTRAINT "seasons_champion_id_teams_id_fk" FOREIGN KEY ("champion_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seasons" ADD CONSTRAINT "seasons_runner_up_id_teams_id_fk" FOREIGN KEY ("runner_up_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "batting_player_idx" ON "batting" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "bowling_player_idx" ON "bowling" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "match_players_player_idx" ON "match_players" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "matches_season_idx" ON "matches" USING btree ("season_id","start_date");--> statement-breakpoint
CREATE INDEX "seasons_league_idx" ON "seasons" USING btree ("league_id");