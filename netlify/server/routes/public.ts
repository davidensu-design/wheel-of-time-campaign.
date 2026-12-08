/**
 * Player API — read-only, and only ever returns rows with visibility = 'published',
 * passed through the whitelisting serializers in lib/serialize.ts.
 */
import { Hono } from "hono";
import { setCookie, deleteCookie } from "hono/cookie";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db, characters, sessions, sessionCharacters } from "../../../db/index.ts";
import { playerAllowed, playerCookieValue, codeMatches, rateLimited, PLAYER_COOKIE } from "../lib/auth.ts";
import { getCampaign, getPlayerAccess } from "../lib/settings.ts";
import { publicCharacter, publicSession } from "../lib/serialize.ts";
import { intParam, notFound } from "../lib/validate.ts";

export const pub = new Hono();

const PUBLISHED_CHAR = eq(characters.visibility, "published");
const PUBLISHED_SESSION = eq(sessions.visibility, "published");

pub.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});

pub.get("/status", async (c) => {
  const [campaign, access] = await Promise.all([getCampaign(), getPlayerAccess()]);
  return c.json({ campaign, locked: access.enabled, unlocked: await playerAllowed(c) });
});

pub.post("/unlock", async (c) => {
  const ip = c.req.header("x-nf-client-connection-ip") || c.req.header("x-forwarded-for") || "unknown";
  if (rateLimited(`unlock:${ip}`)) return c.json({ error: "Too many attempts. Please wait a minute and try again." }, 429);
  const access = await getPlayerAccess();
  if (!access.enabled) return c.json({ ok: true });
  const body = await c.req.json().catch(() => ({}));
  const code = String(body?.code ?? "").trim();
  if (!code || !access.salt || !access.hash || !codeMatches(code, access.salt, access.hash)) {
    return c.json({ error: "That access code is not correct." }, 401);
  }
  const secure = new URL(c.req.url).protocol === "https:";
  setCookie(c, PLAYER_COOKIE, await playerCookieValue(access.version), {
    httpOnly: true,
    secure,
    sameSite: "Lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 120,
  });
  return c.json({ ok: true });
});

pub.post("/lock", (c) => {
  deleteCookie(c, PLAYER_COOKIE, { path: "/" });
  return c.json({ ok: true });
});

// Everything below requires the access code when the DM has enabled one.
pub.use("*", async (c, next) => {
  if (!(await playerAllowed(c))) return c.json({ error: "Enter the campaign access code to continue.", locked: true }, 401);
  await next();
});

pub.get("/overview", async (c) => {
  const [campaign, latest, pcs, counts] = await Promise.all([
    getCampaign(),
    db.select().from(sessions).where(PUBLISHED_SESSION).orderBy(desc(sessions.number), desc(sessions.publishedAt)).limit(3),
    db.select().from(characters).where(and(PUBLISHED_CHAR, eq(characters.kind, "pc"))).orderBy(asc(characters.name)),
    db
      .select({
        npcs: sql<number>`(select count(*)::int from characters where visibility = 'published' and kind = 'npc')`,
        sessions: sql<number>`(select count(*)::int from sessions where visibility = 'published')`,
      })
      .from(sql`(select 1) as one`),
  ]);
  return c.json({
    campaign,
    latestSessions: latest.map((s) => publicSession(s)),
    party: pcs.map(publicCharacter),
    counts: { pcs: pcs.length, npcs: counts[0]?.npcs ?? 0, sessions: counts[0]?.sessions ?? 0 },
  });
});

pub.get("/characters", async (c) => {
  const kind = c.req.query("kind");
  const where = kind === "pc" || kind === "npc" ? and(PUBLISHED_CHAR, eq(characters.kind, kind)) : PUBLISHED_CHAR;
  const rows = await db.select().from(characters).where(where).orderBy(asc(characters.kind), asc(characters.name));
  return c.json(rows.map(publicCharacter));
});

pub.get("/characters/:id", async (c) => {
  const id = intParam(c.req.param("id"));
  const [row] = await db.select().from(characters).where(and(eq(characters.id, id), PUBLISHED_CHAR));
  if (!row) notFound("Not found.");
  const appearances = await db
    .select({ id: sessions.id, number: sessions.number, title: sessions.title, playedOn: sessions.playedOn })
    .from(sessionCharacters)
    .innerJoin(sessions, eq(sessions.id, sessionCharacters.sessionId))
    .where(and(eq(sessionCharacters.characterId, id), PUBLISHED_SESSION))
    .orderBy(asc(sessions.number));
  return c.json({ ...publicCharacter(row), sessions: appearances });
});

pub.get("/sessions", async (c) => {
  const rows = await db.select().from(sessions).where(PUBLISHED_SESSION).orderBy(desc(sessions.number), desc(sessions.publishedAt));
  return c.json(rows.map((s) => publicSession(s)));
});

pub.get("/sessions/:id", async (c) => {
  const id = intParam(c.req.param("id"));
  const [row] = await db.select().from(sessions).where(and(eq(sessions.id, id), PUBLISHED_SESSION));
  if (!row) notFound("Not found.");
  const cast = await db
    .select()
    .from(sessionCharacters)
    .innerJoin(characters, eq(characters.id, sessionCharacters.characterId))
    .where(and(eq(sessionCharacters.sessionId, id), PUBLISHED_CHAR))
    .orderBy(asc(characters.kind), asc(characters.name));
  // Neighbouring published entries for "previous / next" navigation.
  const all = await db.select({ id: sessions.id, number: sessions.number, title: sessions.title }).from(sessions).where(PUBLISHED_SESSION).orderBy(asc(sessions.number), asc(sessions.publishedAt));
  const i = all.findIndex((s) => s.id === id);
  return c.json({
    ...publicSession(row, { full: true }),
    characters: cast.map((r) => publicCharacter(r.characters)),
    previous: all[i - 1] ?? null,
    next: all[i + 1] ?? null,
  });
});
