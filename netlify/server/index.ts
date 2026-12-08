/**
 * Netlify Server entry — all backend code for the campaign site.
 *   /api/dm/*      Dungeon Master API (verified Netlify Identity sign-in required)
 *   /api/public/*  Player API (published content only; optional access code)
 *   /api/media/*   Images, served only to someone allowed to see the owning record
 */
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { eq } from "drizzle-orm";
import type { Config } from "@netlify/server";
import { db, characters } from "../../db/index.ts";
import { dm, media } from "./routes/dm.ts";
import { pub } from "./routes/public.ts";
import { identifyDm, playerAllowed } from "./lib/auth.ts";
import { intParam } from "./lib/validate.ts";

const app = new Hono();

app.use("/api/*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "same-origin");
});

app.route("/api/dm", dm);
app.route("/api/public", pub);

const CONTENT_TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

app.get("/api/media/characters/:id", async (c) => {
  const id = intParam(c.req.param("id"));
  const [row] = await db.select({ imageKey: characters.imageKey, visibility: characters.visibility }).from(characters).where(eq(characters.id, id));
  if (!row?.imageKey) return c.json({ error: "Not found." }, 404);
  const allowed = row.visibility === "published" ? await playerAllowed(c) : (await identifyDm(c, { allowCookie: true })).ok;
  // Unpublished images look exactly like missing ones to anyone but the DM.
  if (!allowed) return c.json({ error: "Not found." }, 404);
  const data = await media().get(row.imageKey, { type: "arrayBuffer" });
  if (!data) return c.json({ error: "Not found." }, 404);
  const ext = row.imageKey.split(".").pop() ?? "jpg";
  return new Response(data, {
    headers: { "Content-Type": CONTENT_TYPES[ext] ?? "application/octet-stream", "Cache-Control": "private, max-age=86400" },
  });
});

app.all("/api/*", (c) => c.json({ error: "Not found." }, 404));

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  if (err instanceof SyntaxError) return c.json({ error: "Invalid JSON body." }, 400);
  console.error(err);
  return c.json({ error: "Something went wrong on the server." }, 500);
});

export default app;

export const config: Config = { path: "/api/*" };
