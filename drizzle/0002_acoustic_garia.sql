CREATE TABLE "fixtures" (
	"id" integer PRIMARY KEY NOT NULL,
	"league_id" text NOT NULL,
	"league_name" text NOT NULL,
	"series" text,
	"round" text,
	"team1_name" text NOT NULL,
	"team1_code" text NOT NULL,
	"team2_name" text NOT NULL,
	"team2_code" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"venue" text,
	"city" text,
	"status" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fixtures" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "fixtures_starts_idx" ON "fixtures" USING btree ("starts_at");