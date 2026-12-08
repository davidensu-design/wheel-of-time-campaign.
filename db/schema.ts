/**
 * Campaign database schema (Netlify Database / Postgres via Drizzle).
 *
 * Phase 1 tables: settings, dm_users, characters, sessions, session_characters, activity_log.
 * Later phases add locations, factions, quests, events, items, relationships, documents,
 * conversions and AI change proposals (see docs/ARCHITECTURE.md).
 *
 * Every player-facing entity carries a `visibility` column:
 *   private   — Dungeon Master only (default for everything)
 *   pending   — ready for review before publication
 *   published — visible on the player website
 *
 * Columns are split into player-facing fields and DM-only fields. The public API selects
 * an explicit whitelist of player-facing columns, so DM-only columns can never leak.
 */
import {
  pgTable,
  serial,
  text,
  integer,
  timestamp,
  date,
  jsonb,
  primaryKey,
  index,
} from "drizzle-orm/pg-core";

export const VISIBILITY = ["private", "pending", "published"] as const;
export type Visibility = (typeof VISIBILITY)[number];

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

const publishing = {
  visibility: text("visibility").$type<Visibility>().notNull().default("private"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
};

/** Key/value campaign settings (campaign title, player access code, secrets for signing cookies). */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Netlify Identity users allowed into the Dungeon Master dashboard. */
export const dmUsers = pgTable("dm_users", {
  id: text("id").primaryKey(), // Netlify Identity user id
  email: text("email").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
});

/** Player characters and NPCs. */
export const characters = pgTable(
  "characters",
  {
    id: serial("id").primaryKey(),
    kind: text("kind").$type<"pc" | "npc">().notNull().default("npc"),
    name: text("name").notNull(),
    // Player-facing fields
    title: text("title").notNull().default(""),
    playerName: text("player_name").notNull().default(""),
    ancestry: text("ancestry").notNull().default(""), // nation / people of origin
    status: text("status").$type<"alive" | "dead" | "missing" | "unknown">().notNull().default("alive"),
    description: text("description").notNull().default(""),
    appearance: text("appearance").notNull().default(""),
    personality: text("personality").notNull().default(""),
    history: text("history").notNull().default(""),
    imageKey: text("image_key"),
    // DM-only fields
    dmNotes: text("dm_notes").notNull().default(""),
    secrets: text("secrets").notNull().default(""),
    gameNotes: text("game_notes").notNull().default(""), // mechanics; rules pending the adaptation manual
    tags: text("tags").array().notNull().default([]),
    ...publishing,
    ...timestamps,
  },
  (t) => [index("characters_kind_idx").on(t.kind), index("characters_visibility_idx").on(t.visibility)],
);

/** Play sessions: raw notes, DM summary and the player-facing journal entry. */
export const sessions = pgTable(
  "sessions",
  {
    id: serial("id").primaryKey(),
    number: integer("number"),
    title: text("title").notNull(),
    status: text("status").$type<"planned" | "played">().notNull().default("played"),
    playedOn: date("played_on"),
    inGameDate: text("in_game_date").notNull().default(""),
    // Player-facing
    publicSummary: text("public_summary").notNull().default(""),
    // DM-only
    rawNotes: text("raw_notes").notNull().default(""),
    dmSummary: text("dm_summary").notNull().default(""),
    prepNotes: text("prep_notes").notNull().default(""),
    ...publishing,
    ...timestamps,
  },
  (t) => [index("sessions_number_idx").on(t.number), index("sessions_visibility_idx").on(t.visibility)],
);

/** Which characters appeared in which session. */
export const sessionCharacters = pgTable(
  "session_characters",
  {
    sessionId: integer("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    characterId: integer("character_id")
      .notNull()
      .references(() => characters.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.characterId] }), index("session_characters_character_idx").on(t.characterId)],
);

/** Audit trail shown on the dashboard. DM-only. */
export const activityLog = pgTable(
  "activity_log",
  {
    id: serial("id").primaryKey(),
    entityType: text("entity_type").notNull(),
    entityId: integer("entity_id"),
    action: text("action").notNull(),
    label: text("label").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("activity_log_created_idx").on(t.createdAt)],
);
