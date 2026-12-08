/**
 * Server-side access control.
 *
 * Dungeon Master: every /api/dm request carries a Netlify Identity access token. The server
 * verifies it with the site's Identity service (never trusting the browser), then checks the
 * user is a Dungeon Master for this campaign:
 *   - Identity role "dm" or "admin", or
 *   - listed in the dm_users table, or
 *   - the very first Identity user to sign in (the campaign owner claims the dashboard).
 * Registration is invite-only, so only people the owner invites can ever sign in.
 *
 * Players: the player website only ever reads published data. Optionally the DM sets an
 * access code; players then need an HMAC-signed, httpOnly cookie obtained by entering it.
 */
import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { createHash, createHmac, scryptSync, randomBytes, timingSafeEqual } from "node:crypto";
import { count, eq, sql } from "drizzle-orm";
import { db, dmUsers } from "../../../db/index.ts";
import { getCookieSecret, getPlayerAccess } from "./settings.ts";

export type DmUser = { id: string; email: string; name?: string };
type AuthResult = { ok: true; user: DmUser } | { ok: false; status: 401 | 403; error: string };

const verified = new Map<string, { result: AuthResult; until: number }>();
const CACHE_MS = 60_000;

const devBypass = () => process.env.NETLIFY_DEV === "true" && process.env.WOT_DEV_DM_BYPASS === "1";

function tokenFrom(c: Context, allowCookie: boolean): string | null {
  const header = c.req.header("authorization");
  if (header?.toLowerCase().startsWith("bearer ")) return header.slice(7).trim() || null;
  // Cookies are only accepted for reads (e.g. <img> tags); writes need the explicit header,
  // which other websites cannot attach, so cross-site request forgery is not possible.
  if (allowCookie) return getCookie(c, "nf_jwt") ?? null;
  return null;
}

function jwtExpired(token: string): boolean {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return typeof payload.exp === "number" && payload.exp * 1000 < Date.now();
  } catch {
    return true;
  }
}

async function authorize(identityUser: { id: string; email: string; app_metadata?: { roles?: string[] }; user_metadata?: { full_name?: string } }): Promise<AuthResult> {
  const user: DmUser = { id: identityUser.id, email: identityUser.email, name: identityUser.user_metadata?.full_name };
  const roles = identityUser.app_metadata?.roles ?? [];
  const [existing] = await db.select().from(dmUsers).where(eq(dmUsers.id, user.id)).limit(1);
  if (existing || roles.includes("dm") || roles.includes("admin")) {
    if (!existing) await db.insert(dmUsers).values({ id: user.id, email: user.email }).onConflictDoNothing();
    else await db.update(dmUsers).set({ lastSeenAt: new Date(), email: user.email }).where(eq(dmUsers.id, user.id));
    return { ok: true, user };
  }
  // First sign-in ever claims the dashboard (atomic: only inserts while the table is empty).
  await db.execute(sql`
    INSERT INTO dm_users (id, email)
    SELECT ${user.id}, ${user.email}
    WHERE NOT EXISTS (SELECT 1 FROM dm_users)
    ON CONFLICT DO NOTHING`);
  const [claimed] = await db.select().from(dmUsers).where(eq(dmUsers.id, user.id)).limit(1);
  if (claimed) return { ok: true, user };
  return { ok: false, status: 403, error: "This account is not a Dungeon Master for this campaign." };
}

export async function identifyDm(c: Context, { allowCookie = false } = {}): Promise<AuthResult> {
  if (devBypass()) return { ok: true, user: { id: "local-dev", email: "dm@localhost", name: "Local DM" } };

  const token = tokenFrom(c, allowCookie);
  if (!token) return { ok: false, status: 401, error: "Please sign in." };
  if (jwtExpired(token)) return { ok: false, status: 401, error: "Your session has expired. Please sign in again." };

  const key = createHash("sha256").update(token).digest("hex");
  const hit = verified.get(key);
  if (hit && hit.until > Date.now()) return hit.result;

  const identityUrl = new URL("/.netlify/identity/user", c.req.url).href;
  let res: Response;
  try {
    res = await fetch(identityUrl, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) });
  } catch (err) {
    console.error("Identity verification failed", err);
    return { ok: false, status: 401, error: "Could not verify your sign-in. Please try again." };
  }
  if (!res.ok) return { ok: false, status: 401, error: "Please sign in." };

  const result = await authorize(await res.json());
  if (verified.size > 500) verified.clear();
  verified.set(key, { result, until: Date.now() + CACHE_MS });
  return result;
}

export async function dmCount(): Promise<number> {
  const [row] = await db.select({ n: count() }).from(dmUsers);
  return row?.n ?? 0;
}

/* ---------------------------- Player access code ---------------------------- */

export const PLAYER_COOKIE = "wot_player";

export function hashCode(code: string, salt = randomBytes(16).toString("hex")) {
  const hash = scryptSync(code.normalize("NFKC"), salt, 32).toString("hex");
  return { salt, hash };
}

export function codeMatches(code: string, salt: string, hash: string): boolean {
  const candidate = Buffer.from(hashCode(code, salt).hash, "hex");
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

export async function playerCookieValue(version: number): Promise<string> {
  const mac = createHmac("sha256", await getCookieSecret()).update(`player:${version}`).digest("hex");
  return `${version}.${mac}`;
}

/** True when players may read published content (no code set, valid cookie, or a signed-in DM). */
export async function playerAllowed(c: Context): Promise<boolean> {
  const access = await getPlayerAccess();
  if (!access.enabled) return true;
  const cookie = getCookie(c, PLAYER_COOKIE);
  if (cookie) {
    const expected = Buffer.from(await playerCookieValue(access.version));
    const given = Buffer.from(cookie);
    if (given.length === expected.length && timingSafeEqual(given, expected)) return true;
  }
  if (getCookie(c, "nf_jwt") || c.req.header("authorization")) {
    const dm = await identifyDm(c, { allowCookie: true });
    if (dm.ok) return true;
  }
  return false;
}

/* ------------------------------ Rate limiting ------------------------------- */

const attempts = new Map<string, { n: number; reset: number }>();
export function rateLimited(key: string, max = 10, windowMs = 60_000): boolean {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || a.reset < now) {
    if (attempts.size > 5000) attempts.clear();
    attempts.set(key, { n: 1, reset: now + windowMs });
    return false;
  }
  a.n += 1;
  return a.n > max;
}
