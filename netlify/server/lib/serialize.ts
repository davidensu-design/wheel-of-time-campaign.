/**
 * Player-facing serializers. These are the ONLY shapes the public API returns.
 * Each one copies an explicit whitelist of player-facing fields — DM-only columns
 * (notes, secrets, raw session notes, game notes, tags, storage keys) are never included.
 */
import { createHash } from "node:crypto";
import type { characters, sessions } from "../../../db/schema.ts";

type CharacterRow = typeof characters.$inferSelect;
type SessionRow = typeof sessions.$inferSelect;

export const imageUrl = (type: string, id: number, key: string | null | undefined) =>
  key ? `/api/media/${type}/${id}?v=${createHash("sha1").update(key).digest("hex").slice(0, 10)}` : null;

export function publicCharacter(r: CharacterRow) {
  return {
    id: r.id,
    kind: r.kind,
    name: r.name,
    title: r.title,
    playerName: r.playerName,
    ancestry: r.ancestry,
    status: r.status,
    description: r.description,
    appearance: r.appearance,
    personality: r.personality,
    history: r.history,
    imageUrl: imageUrl("characters", r.id, r.imageKey),
  };
}

export function publicSession(r: SessionRow, { full = false } = {}) {
  const base = {
    id: r.id,
    number: r.number,
    title: r.title,
    playedOn: r.playedOn,
    inGameDate: r.inGameDate,
    excerpt: r.publicSummary.replace(/[#*_>`-]/g, "").replace(/\s+/g, " ").trim().slice(0, 240),
  };
  return full ? { ...base, publicSummary: r.publicSummary } : base;
}

/** DM shapes include everything except raw storage keys. */
export function dmCharacter(r: CharacterRow) {
  const { imageKey, ...rest } = r;
  return { ...rest, imageUrl: imageUrl("characters", r.id, imageKey) };
}
