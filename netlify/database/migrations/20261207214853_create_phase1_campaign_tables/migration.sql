CREATE TABLE "activity_log" (
	"id" serial PRIMARY KEY,
	"entity_type" text NOT NULL,
	"entity_id" integer,
	"action" text NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "characters" (
	"id" serial PRIMARY KEY,
	"kind" text DEFAULT 'npc' NOT NULL,
	"name" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"player_name" text DEFAULT '' NOT NULL,
	"ancestry" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'alive' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"appearance" text DEFAULT '' NOT NULL,
	"personality" text DEFAULT '' NOT NULL,
	"history" text DEFAULT '' NOT NULL,
	"image_key" text,
	"dm_notes" text DEFAULT '' NOT NULL,
	"secrets" text DEFAULT '' NOT NULL,
	"game_notes" text DEFAULT '' NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"visibility" text DEFAULT 'private' NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dm_users" (
	"id" text PRIMARY KEY,
	"email" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "session_characters" (
	"session_id" integer,
	"character_id" integer,
	CONSTRAINT "session_characters_pkey" PRIMARY KEY("session_id","character_id")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" serial PRIMARY KEY,
	"number" integer,
	"title" text NOT NULL,
	"status" text DEFAULT 'played' NOT NULL,
	"played_on" date,
	"in_game_date" text DEFAULT '' NOT NULL,
	"public_summary" text DEFAULT '' NOT NULL,
	"raw_notes" text DEFAULT '' NOT NULL,
	"dm_summary" text DEFAULT '' NOT NULL,
	"prep_notes" text DEFAULT '' NOT NULL,
	"visibility" text DEFAULT 'private' NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "activity_log_created_idx" ON "activity_log" ("created_at");--> statement-breakpoint
CREATE INDEX "characters_kind_idx" ON "characters" ("kind");--> statement-breakpoint
CREATE INDEX "characters_visibility_idx" ON "characters" ("visibility");--> statement-breakpoint
CREATE INDEX "session_characters_character_idx" ON "session_characters" ("character_id");--> statement-breakpoint
CREATE INDEX "sessions_number_idx" ON "sessions" ("number");--> statement-breakpoint
CREATE INDEX "sessions_visibility_idx" ON "sessions" ("visibility");--> statement-breakpoint
ALTER TABLE "session_characters" ADD CONSTRAINT "session_characters_session_id_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "session_characters" ADD CONSTRAINT "session_characters_character_id_characters_id_fkey" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE CASCADE;