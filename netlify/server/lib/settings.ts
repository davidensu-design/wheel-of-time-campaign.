/** Campaign settings stored in the `settings` table, plus secrets used for signing cookies. */
import { eq } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { db, settings } from "../../../db/index.ts";

export type CampaignInfo = { name: string; subtitle: string; intro: string };
export type PlayerAccess = { enabled: boolean; salt?: string; hash?: string; version: number };

export const DEFAULT_CAMPAIGN: CampaignInfo = {
  name: "The Wheel of Time",
  subtitle: "Prophecies of the Dragon",
  intro:
    "A chronicle of our journey through the world of the Wheel. Discover the characters, places, events and stories that shape our campaign.",
};

const cache = new Map<string, { value: unknown; until: number }>();
const TTL_MS = 10_000;

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value as T;
  const [row] = await db.select().from(settings).where(eq(settings.key, key)).limit(1);
  const value = (row?.value as T) ?? fallback;
  cache.set(key, { value, until: Date.now() + TTL_MS });
  return value;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
  cache.set(key, { value, until: Date.now() + TTL_MS });
}

export async function getCampaign(): Promise<CampaignInfo> {
  return { ...DEFAULT_CAMPAIGN, ...(await getSetting<Partial<CampaignInfo>>("campaign", {})) };
}

export async function getPlayerAccess(): Promise<PlayerAccess> {
  return getSetting<PlayerAccess>("player_access", { enabled: false, version: 0 });
}

/** Random server-side secret for HMAC-signing the player access cookie. Never leaves the server. */
export async function getCookieSecret(): Promise<string> {
  const existing = await getSetting<{ secret?: string }>("cookie_secret", {});
  if (existing.secret) return existing.secret;
  const secret = randomBytes(32).toString("hex");
  // Insert only if absent so concurrent instances agree on one secret.
  await db.insert(settings).values({ key: "cookie_secret", value: { secret } }).onConflictDoNothing();
  cache.delete("cookie_secret");
  const stored = await getSetting<{ secret?: string }>("cookie_secret", {});
  return stored.secret ?? secret;
}
