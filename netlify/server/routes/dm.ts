/** Dungeon Master API — every route here requires a verified DM (see lib/auth.ts). */
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { and, asc, count, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { db, characters, sessions, sessionCharacters, activityLog, dmUsers, VISIBILITY } from "../../../db/index.ts";
import { identifyDm, hashCode, type DmUser } from "../lib/auth.ts";
import { pick, intParam, intList, likePattern, notFound, bad, type Spec } from "../lib/validate.ts";
import { dmCharacter } from "../lib/serialize.ts";
import { getCampaign, setSetting, getPlayerAccess } from "../lib/settings.ts";

type Env = { Variables: { dm: DmUser } };
export const dm = new Hono<Env>();

export const media = () => getStore("campaign-media");
const IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

dm.use("*", async (c, next) => {
  const result = await identifyDm(c, { allowCookie: c.req.method === "GET" });
  if (!result.ok) return c.json({ error: result.error }, result.status);
  c.set("dm", result.user);
  c.header("Cache-Control", "no-store");
  await next();
});

async function log(entityType: string, entityId: number | null, action: string, label: string) {
  await db.insert(activityLog).values({ entityType, entityId, action, label: label.slice(0, 200) });
}

/** Stamp publication time when an item becomes published; clear it when withdrawn. */
function withPublishStamp(patch: Record<string, unknown>, previous?: string) {
  if (patch.visibility === "published" && previous !== "published") patch.publishedAt = new Date();
  if (patch.visibility && patch.visibility !== "published") patch.publishedAt = null;
  return patch;
}

/* --------------------------------- Account --------------------------------- */

dm.get("/me", async (c) => {
  const dms = await db.select({ email: dmUsers.email, createdAt: dmUsers.createdAt }).from(dmUsers).orderBy(asc(dmUsers.createdAt));
  return c.json({ user: c.get("dm"), dungeonMasters: dms });
});

/* -------------------------------- Dashboard -------------------------------- */

dm.get("/dashboard", async (c) => {
  const [charCounts, sessionCounts, recent, latestSessions, campaign] = await Promise.all([
    db.select({ kind: characters.kind, visibility: characters.visibility, n: count() }).from(characters).groupBy(characters.kind, characters.visibility),
    db.select({ status: sessions.status, visibility: sessions.visibility, n: count() }).from(sessions).groupBy(sessions.status, sessions.visibility),
    db.select().from(activityLog).orderBy(desc(activityLog.createdAt)).limit(12),
    db
      .select({ id: sessions.id, number: sessions.number, title: sessions.title, playedOn: sessions.playedOn, status: sessions.status, visibility: sessions.visibility })
      .from(sessions)
      .orderBy(desc(sessions.number), desc(sessions.createdAt))
      .limit(5),
    getCampaign(),
  ]);
  const sum = (rows: { n: number }[]) => rows.reduce((a, r) => a + Number(r.n), 0);
  return c.json({
    campaign,
    counts: {
      pcs: sum(charCounts.filter((r) => r.kind === "pc")),
      npcs: sum(charCounts.filter((r) => r.kind === "npc")),
      sessionsPlayed: sum(sessionCounts.filter((r) => r.status === "played")),
      sessionsPlanned: sum(sessionCounts.filter((r) => r.status === "planned")),
      pending: sum([...charCounts, ...sessionCounts].filter((r) => r.visibility === "pending")),
      published: sum([...charCounts, ...sessionCounts].filter((r) => r.visibility === "published")),
    },
    recent,
    latestSessions,
  });
});

/* -------------------------------- Characters ------------------------------- */

const characterSpec: Spec = {
  kind: { type: "enum", values: ["pc", "npc"] },
  name: { type: "text", max: 200, required: true },
  title: { type: "text", max: 200 },
  playerName: { type: "text", max: 200 },
  ancestry: { type: "text", max: 200 },
  status: { type: "enum", values: ["alive", "dead", "missing", "unknown"] },
  description: { type: "text" },
  appearance: { type: "text" },
  personality: { type: "text" },
  history: { type: "text" },
  dmNotes: { type: "text" },
  secrets: { type: "text" },
  gameNotes: { type: "text" },
  tags: { type: "tags" },
  visibility: { type: "enum", values: VISIBILITY },
};

dm.get("/characters", async (c) => {
  const { q, kind, visibility, status } = c.req.query();
  const where: SQL[] = [];
  if (kind === "pc" || kind === "npc") where.push(eq(characters.kind, kind));
  if (visibility && (VISIBILITY as readonly string[]).includes(visibility)) where.push(eq(characters.visibility, visibility as never));
  if (status) where.push(eq(characters.status, status as never));
  if (q?.trim()) {
    const p = likePattern(q.trim());
    where.push(
      or(
        ilike(characters.name, p),
        ilike(characters.title, p),
        ilike(characters.ancestry, p),
        ilike(characters.playerName, p),
        ilike(characters.description, p),
        ilike(characters.dmNotes, p),
        ilike(characters.secrets, p),
        sql`array_to_string(${characters.tags}, ' ') ILIKE ${p}`,
      )!,
    );
  }
  const rows = await db.select().from(characters).where(and(...where)).orderBy(asc(characters.kind), asc(characters.name));
  return c.json(rows.map(dmCharacter));
});

dm.get("/characters/:id", async (c) => {
  const id = intParam(c.req.param("id"));
  const [row] = await db.select().from(characters).where(eq(characters.id, id));
  if (!row) notFound("Character not found.");
  const appearances = await db
    .select({ id: sessions.id, number: sessions.number, title: sessions.title, playedOn: sessions.playedOn, visibility: sessions.visibility })
    .from(sessionCharacters)
    .innerJoin(sessions, eq(sessions.id, sessionCharacters.sessionId))
    .where(eq(sessionCharacters.characterId, id))
    .orderBy(asc(sessions.number));
  return c.json({ ...dmCharacter(row), sessions: appearances });
});

dm.post("/characters", async (c) => {
  const data = withPublishStamp(pick(await c.req.json(), characterSpec, { create: true }));
  const [row] = await db.insert(characters).values(data as typeof characters.$inferInsert).returning();
  await log("character", row.id, "created", row.name);
  return c.json(dmCharacter(row), 201);
});

dm.patch("/characters/:id", async (c) => {
  const id = intParam(c.req.param("id"));
  const [prev] = await db.select({ visibility: characters.visibility }).from(characters).where(eq(characters.id, id));
  if (!prev) notFound("Character not found.");
  const patch = withPublishStamp(pick(await c.req.json(), characterSpec), prev.visibility);
  if (!Object.keys(patch).length) bad("Nothing to update.");
  const [row] = await db.update(characters).set({ ...patch, updatedAt: new Date() }).where(eq(characters.id, id)).returning();
  await log("character", id, patch.visibility && patch.visibility !== prev.visibility ? `marked ${patch.visibility}` : "updated", row.name);
  return c.json(dmCharacter(row));
});

dm.delete("/characters/:id", async (c) => {
  const id = intParam(c.req.param("id"));
  const [row] = await db.delete(characters).where(eq(characters.id, id)).returning();
  if (!row) notFound("Character not found.");
  if (row.imageKey) await media().delete(row.imageKey);
  await log("character", null, "deleted", row.name);
  return c.json({ ok: true });
});

dm.put("/characters/:id/image", async (c) => {
  const id = intParam(c.req.param("id"));
  const type = (c.req.header("content-type") || "").split(";")[0].trim();
  const ext = IMAGE_TYPES[type];
  if (!ext) bad("Upload a JPEG, PNG or WebP image.");
  const buf = await c.req.arrayBuffer();
  if (!buf.byteLength) bad("The image is empty.");
  if (buf.byteLength > MAX_IMAGE_BYTES) bad("Images must be under 4 MB.");
  const [prev] = await db.select({ imageKey: characters.imageKey }).from(characters).where(eq(characters.id, id));
  if (!prev) notFound("Character not found.");
  const key = `characters/${id}/${randomUUID()}.${ext}`;
  await media().set(key, buf);
  const [row] = await db.update(characters).set({ imageKey: key, updatedAt: new Date() }).where(eq(characters.id, id)).returning();
  if (prev.imageKey) await media().delete(prev.imageKey);
  await log("character", id, "portrait updated", row.name);
  return c.json(dmCharacter(row));
});

dm.delete("/characters/:id/image", async (c) => {
  const id = intParam(c.req.param("id"));
  const [prev] = await db.select({ imageKey: characters.imageKey }).from(characters).where(eq(characters.id, id));
  if (!prev) notFound("Character not found.");
  const [row] = await db.update(characters).set({ imageKey: null, updatedAt: new Date() }).where(eq(characters.id, id)).returning();
  if (prev.imageKey) await media().delete(prev.imageKey);
  return c.json(dmCharacter(row));
});

/* --------------------------------- Sessions -------------------------------- */

const sessionSpec: Spec = {
  number: { type: "int", min: 0, max: 100000, nullable: true },
  title: { type: "text", max: 300, required: true },
  status: { type: "enum", values: ["planned", "played"] },
  playedOn: { type: "date" },
  inGameDate: { type: "text", max: 200 },
  publicSummary: { type: "text", max: 100000 },
  rawNotes: { type: "text", max: 200000 },
  dmSummary: { type: "text", max: 100000 },
  prepNotes: { type: "text", max: 100000 },
  visibility: { type: "enum", values: VISIBILITY },
};

async function setSessionCharacters(sessionId: number, ids: number[]) {
  await db.delete(sessionCharacters).where(eq(sessionCharacters.sessionId, sessionId));
  if (!ids.length) return;
  const valid = await db.select({ id: characters.id }).from(characters).where(inArray(characters.id, ids));
  if (valid.length) await db.insert(sessionCharacters).values(valid.map((v) => ({ sessionId, characterId: v.id })));
}

async function sessionCharacterIds(sessionId: number) {
  const rows = await db.select({ id: sessionCharacters.characterId }).from(sessionCharacters).where(eq(sessionCharacters.sessionId, sessionId));
  return rows.map((r) => r.id);
}

dm.get("/sessions", async (c) => {
  const { q, status, visibility } = c.req.query();
  const where: SQL[] = [];
  if (status === "planned" || status === "played") where.push(eq(sessions.status, status));
  if (visibility && (VISIBILITY as readonly string[]).includes(visibility)) where.push(eq(sessions.visibility, visibility as never));
  if (q?.trim()) {
    const p = likePattern(q.trim());
    where.push(or(ilike(sessions.title, p), ilike(sessions.publicSummary, p), ilike(sessions.rawNotes, p), ilike(sessions.dmSummary, p), ilike(sessions.prepNotes, p), ilike(sessions.inGameDate, p))!);
  }
  const rows = await db
    .select({
      id: sessions.id,
      number: sessions.number,
      title: sessions.title,
      status: sessions.status,
      playedOn: sessions.playedOn,
      inGameDate: sessions.inGameDate,
      visibility: sessions.visibility,
      updatedAt: sessions.updatedAt,
      hasPublicSummary: sql<boolean>`length(${sessions.publicSummary}) > 0`,
      characterCount: sql<number>`(select count(*)::int from session_characters sc where sc.session_id = ${sessions.id})`,
    })
    .from(sessions)
    .where(and(...where))
    .orderBy(desc(sessions.number), desc(sessions.createdAt));
  return c.json(rows);
});

dm.get("/sessions/:id", async (c) => {
  const id = intParam(c.req.param("id"));
  const [row] = await db.select().from(sessions).where(eq(sessions.id, id));
  if (!row) notFound("Session not found.");
  return c.json({ ...row, characterIds: await sessionCharacterIds(id) });
});

dm.post("/sessions", async (c) => {
  const body = await c.req.json();
  const data = withPublishStamp(pick(body, sessionSpec, { create: true }));
  if (data.number === undefined) {
    const [{ max }] = await db.select({ max: sql<number | null>`max(${sessions.number})` }).from(sessions);
    data.number = (max ?? 0) + 1;
  }
  const [row] = await db.insert(sessions).values(data as typeof sessions.$inferInsert).returning();
  await setSessionCharacters(row.id, intList(body.characterIds));
  await log("session", row.id, "created", `Session ${row.number ?? ""}: ${row.title}`);
  return c.json({ ...row, characterIds: await sessionCharacterIds(row.id) }, 201);
});

dm.patch("/sessions/:id", async (c) => {
  const id = intParam(c.req.param("id"));
  const body = await c.req.json();
  const [prev] = await db.select({ visibility: sessions.visibility }).from(sessions).where(eq(sessions.id, id));
  if (!prev) notFound("Session not found.");
  const patch = withPublishStamp(pick(body, sessionSpec), prev.visibility);
  const [row] = Object.keys(patch).length
    ? await db.update(sessions).set({ ...patch, updatedAt: new Date() }).where(eq(sessions.id, id)).returning()
    : await db.select().from(sessions).where(eq(sessions.id, id));
  if (body.characterIds !== undefined) await setSessionCharacters(id, intList(body.characterIds));
  await log("session", id, patch.visibility && patch.visibility !== prev.visibility ? `marked ${patch.visibility}` : "updated", `Session ${row.number ?? ""}: ${row.title}`);
  return c.json({ ...row, characterIds: await sessionCharacterIds(id) });
});

dm.delete("/sessions/:id", async (c) => {
  const id = intParam(c.req.param("id"));
  const [row] = await db.delete(sessions).where(eq(sessions.id, id)).returning();
  if (!row) notFound("Session not found.");
  await log("session", null, "deleted", `Session ${row.number ?? ""}: ${row.title}`);
  return c.json({ ok: true });
});

/* ------------------------------- Publishing -------------------------------- */

const PUBLISHABLE = { character: characters, session: sessions } as const;

dm.get("/publishing", async (c) => {
  const [chars, sess] = await Promise.all([
    db
      .select({ id: characters.id, name: characters.name, kind: characters.kind, title: characters.title, visibility: characters.visibility, updatedAt: characters.updatedAt, publishedAt: characters.publishedAt })
      .from(characters)
      .where(inArray(characters.visibility, ["pending", "published"]))
      .orderBy(asc(characters.name)),
    db
      .select({ id: sessions.id, number: sessions.number, title: sessions.title, visibility: sessions.visibility, updatedAt: sessions.updatedAt, publishedAt: sessions.publishedAt })
      .from(sessions)
      .where(inArray(sessions.visibility, ["pending", "published"]))
      .orderBy(desc(sessions.number)),
  ]);
  const access = await getPlayerAccess();
  return c.json({
    characters: chars,
    sessions: sess,
    campaign: await getCampaign(),
    playerAccess: { enabled: access.enabled },
  });
});

dm.post("/publishing/visibility", async (c) => {
  const body = await c.req.json();
  const visibility = body?.visibility;
  if (!(VISIBILITY as readonly string[]).includes(visibility)) bad("Unknown visibility.");
  const items: { type: keyof typeof PUBLISHABLE; id: number }[] = Array.isArray(body.items) ? body.items.slice(0, 500) : [];
  let changed = 0;
  for (const [type, table] of Object.entries(PUBLISHABLE) as [keyof typeof PUBLISHABLE, typeof characters | typeof sessions][]) {
    const ids = intList(items.filter((i) => i?.type === type).map((i) => i.id));
    if (!ids.length) continue;
    const set: Record<string, unknown> = { visibility, updatedAt: new Date() };
    if (visibility !== "published") set.publishedAt = null;
    // Only stamp publishedAt for rows that weren't already published.
    const res = await db
      .update(table)
      .set({ ...set, ...(visibility === "published" ? { publishedAt: sql`coalesce(${table.publishedAt}, now())` } : {}) })
      .where(inArray(table.id, ids))
      .returning({ id: table.id });
    changed += res.length;
  }
  if (changed) await log("publishing", null, `marked ${visibility}`, `${changed} item${changed === 1 ? "" : "s"}`);
  return c.json({ ok: true, changed });
});

/* -------------------------------- Settings --------------------------------- */

dm.put("/settings/campaign", async (c) => {
  const data = pick(await c.req.json(), { name: { type: "text", max: 200, required: true }, subtitle: { type: "text", max: 300 }, intro: { type: "text", max: 5000 } }, { create: true });
  const campaign = { ...(await getCampaign()), ...data };
  await setSetting("campaign", campaign);
  await log("settings", null, "updated", "Campaign details");
  return c.json(campaign);
});

dm.put("/settings/player-access", async (c) => {
  const body = await c.req.json();
  const prev = await getPlayerAccess();
  if (!body?.enabled) {
    await setSetting("player_access", { enabled: false, version: prev.version + 1 });
    await log("settings", null, "disabled", "Player access code");
    return c.json({ enabled: false });
  }
  const code = String(body.code ?? "").trim();
  if (code.length < 4) bad("The access code must be at least 4 characters.");
  if (code.length > 100) bad("The access code is too long.");
  // Bumping the version invalidates every player cookie issued for the old code.
  await setSetting("player_access", { enabled: true, ...hashCode(code), version: prev.version + 1 });
  await log("settings", null, "updated", "Player access code");
  return c.json({ enabled: true });
});

/* --------------------------------- Backup ---------------------------------- */

dm.get("/export", async (c) => {
  const [chars, sess, links, activity] = await Promise.all([
    db.select().from(characters).orderBy(asc(characters.id)),
    db.select().from(sessions).orderBy(asc(sessions.id)),
    db.select().from(sessionCharacters),
    db.select().from(activityLog).orderBy(asc(activityLog.id)),
  ]);
  const payload = {
    format: "wot-campaign-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    note: "Portrait images are stored separately and are referenced by imageKey.",
    campaign: await getCampaign(),
    characters: chars,
    sessions: sess,
    sessionCharacters: links,
    activityLog: activity,
  };
  const stamp = new Date().toISOString().slice(0, 10);
  c.header("Content-Disposition", `attachment; filename="wot-campaign-backup-${stamp}.json"`);
  return c.json(payload);
});

dm.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  if (err instanceof SyntaxError) return c.json({ error: "Invalid JSON body." }, 400);
  console.error(err);
  return c.json({ error: "Something went wrong on the server." }, 500);
});
