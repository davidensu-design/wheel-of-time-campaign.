# Project memory

## Product intent & audience

- "The Wheel of Time: Prophecies of the Dragon" — website for managing an existing tabletop RPG campaign.
- Two audiences: the DM (dashboard: characters/NPCs, sessions, publishing, settings, backups) and players (read-only published content, optionally gated by access code).
- Roadmap phases (PLAN.md): Phase 1 = core characters/sessions/publishing; Phase 2 = locations, factions, quests, timeline, items, cross-links; Phase 3 = document library + AI assistant with DM-approved proposals; Phase 4 = D&D adaptation manual; Phase 5 = generators, map tools, polish.
- Owner wants continuation of the project by a developer, not a rebuild; reviews findings before authorizing changes.

## Brand personality & voice

- Epic fantasy tone matching the Wheel of Time theme; DM-facing UI can be more utilitarian, player-facing pages should feel like an in-world campaign chronicle.

## Visual design & UX direction

- Theme tokens (specified, CSS not yet built): charcoal, parchment, gold, burgundy; fonts Cinzel (display), Cormorant (serif body), Inter (UI).
- Architecture: framework-free static frontend in `public/` (plain HTML/CSS/ES modules) consuming the Hono `/api/*` backend; no SPA framework.
- Planned frontend files: shared `theme.css` + `common.js` (fetch helper, Identity session, layout/nav, formatting, markdown-lite); player pages (`index.html`, `party.html`, `npcs.html`, `journal.html`, `session.html`); DM pages under `dm/` (already served with noindex headers).
- Player UX: access-code unlock screen when `/api/public/status` reports locked; session detail with prev/next navigation and cast list.
- Prefer patterns matching existing backend contract (whitelist serializers, visibility private → pending → published).

## Decisions, constraints & rationale

- Project audit completed; no files modified. `public/index.html` is a stub — entire frontend still to be built.
- Backend is complete and high quality: Hono app in `netlify/server` with DM routes (dashboard, characters/NPCs CRUD, portrait upload, sessions CRUD with attendance, publishing queue, settings, JSON export) and public player routes (all filtered to published, whitelisted fields). Do not rebuild or restructure it.
- Database: single Postgres via Netlify Database + Drizzle (`db/schema.ts` is source of truth), 6 tables: `settings`, `dm_users`, `characters`, `sessions`, `session_characters`, `activity_log`. Do not create another database.
- Auth: Netlify Identity (invite-only DM via role `dm`/`admin`, `dm_users`, or first-user claim); player access code hashed with scrypt, cookie versioning. Portraits in Netlify Blobs (JPEG/PNG/WebP, ≤4 MB).
- Constraints from owner: no backend rebuild, no new database/infrastructure, no paid services, no removal of existing functionality, no architecture changes without approval.
- Priority: build the actual website pages and visual interface, frontend-first.
- Agreed plan: 1) theme.css + common.js foundation → 2) player site → 3) DM dashboard pages → 4) later PLAN.md phases as separate milestones.
- Dependencies: Netlify platform (Functions/Server, Database, Blobs, Identity — free tier suffices); npm: hono, drizzle-orm, @netlify/server/database/blobs/identity; Node 24+.
- Local dev: `npm install` + Netlify CLI (`netlify-dev`); `WOT_DEV_DM_BYPASS=1` skips DM sign-in locally; schema changes via `npx drizzle-kit generate`. Deploy by attaching to Netlify; `netlify.toml` already configured (publish dir, Node version, security headers).

## Open questions & assumptions

- Awaiting owner approval before any file modifications; next step is theme + shared frontend foundation (or straight to player site, owner's choice).
- Exact visual details (beyond the token palette) not yet specified — confirm layout/component preferences during frontend build.
- Assumed Netlify free tier remains sufficient; re-evaluate if portrait storage grows.
- Sandbox lacks Netlify CLI, so local runtime behavior of the backend was verified by code inspection, not execution.