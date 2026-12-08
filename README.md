# The Wheel of Time: Campaign Website

A browser-based campaign site for a *Prophecies of the Dragon* tabletop campaign. It has a private Dungeon Master dashboard and a separate player chronicle that shows only content the DM has published.

## Tech
Netlify Server (Hono, TypeScript), Netlify Database (Postgres with Drizzle ORM), Netlify Blobs, Netlify Identity (invite-only), and a static HTML/CSS/JS frontend in `public/`.

## Run locally
```
npm install
netlify dev --port 8889
```
Node 24+ is required. Set `WOT_DEV_DM_BYPASS=1` to skip the DM sign-in during local dev only. Schema changes: edit `db/schema.ts`, then run `npx drizzle-kit generate --name <change>`.

## Roadmap
See `PLAN.md`. The Phase 1 backend is done; the Phase 1 frontend comes next, followed by Phases 2–5.
