# Project memory

## Product intent & audience

- "The Wheel of Time: Prophecies of the Dragon" — website for managing an existing tabletop RPG campaign.
- Two audiences: the DM (dashboard: characters/NPCs, sessions, publishing, settings, backups) and players (read-only published content, optionally gated by access code).
- Roadmap phases (PLAN.md): Phase 1 = core characters/sessions/publishing; Phase 2 = locations, factions, quests, timeline, items, cross-links; Phase 3 = document library + AI assistant; Phase 4 = D&D adaptation manual; Phase 5 = generators, map tools, polish.
- Owner drives via incremental review: wants proposals before changes, no rebuilds of working backend/infrastructure.

## Brand personality & voice

- Epic fantasy tone matching Wheel of Time theme; DM-facing UI utilitarian, player-facing pages feel like an in-world campaign chronicle.
- Owner's original frontend (WOT_Web.zip) defines the design language: parchment scroll profiles, ornamental details, expandable character cards — this should be preserved and extended to new pages.

## Visual design & UX direction

- Original `theme.css` (from WOT_Web.zip, extracted to `.audit_wot_web/`) is complete and high quality: charcoal/parchment/gold/burgundy tokens, buttons, forms, visibility badges, toasts, modals, spinner, `prose` class. Adopt near-verbatim (fix broken `css/` path references).
- Original `common.js` is a ready ES module: `esc()`, safe markdown `md()`, `toast()`, `confirmDialog()`, `debounce()`, `fmtDate()`, `resizeImage()` (data-URL — needs adapting to binary blob upload), Wheel SVG, `initials()`, status labels. Uses Lucide icons via CDN.
- Original mockups: `index.html` landing (buttons were alert stubs), `dm.html` full DM dashboard mockup (sidebar, stat cards, recent activity, empty states), `pages/characters.html` advanced gallery with filters/search/creation modal — but all data was in-memory only.
- Proposed `public/` layout: `theme.css`, `common.js`, `index.html`, player pages (`party/journal/session/character.html`), `dm/` (`index` dashboard, `characters`, `sessions`, `publishing`, `settings`, sign-in). Sidebar entries for Maps/Quests/Timeline to be hidden or "coming soon" (phase 2).
- Owner asked: interface language (English vs Spanish — mockups mixed both), whether future-phase links are hidden or shown as placeholders, and Lucide CDN vs Unicode symbols — unanswered.

## Decisions, constraints & rationale

- Backend is complete and high quality: Hono app in `netlify/server` with DM routes (dashboard, characters/NPCs CRUD, portrait upload, sessions CRUD with attendance, publishing queue, settings, JSON export) and public player routes (published-only, whitelisted fields). Do not rebuild or restructure it.
- Database: single Postgres via Netlify Database + Drizzle (`db/schema.ts` source of truth), 6 tables: `settings`, `dm_users`, `characters`, `sessions`, `session_characters`, `activity_log`. No new database.
- Auth: Netlify Identity (invite-only DM via role `dm`/`admin`, `dm_users`, or first-user claim); player access code hashed with scrypt, cookie versioning. Portraits in Netlify Blobs (JPEG/PNG/WebP, ≤4 MB).
- Constraints: no backend rebuild, no new DB/infrastructure, no paid services, no removal of existing functionality, no architecture changes without approval.
- Data-model mapping original→backend: `type PC/NPC` → `kind pc/npc`; `subtitle` → `title`; add `ancestry`, `status`, `playerName`, DM notes/secrets, tags, visibility flow (private → pending → published); portraits as binary uploads to `PUT /api/dm/characters/:id/image`, served via `/api/media/characters/:id` (replace data-URLs).
- Agreed integration plan: adopt original design intact, replace in-memory data layer with existing API. Build order: theme + common.js → DM characters (most complete page) → dashboard → sessions → publishing/settings → player portal.
- Dependencies: Netlify platform (Functions, Database, Blobs, Identity — free tier); npm: hono, drizzle-orm, @netlify/* packages; Node 24+. Local dev via Netlify CLI; `WOT_DEV_DM_BYPASS=1` skips DM sign-in locally; schema changes via `npx drizzle-kit generate`.
- `.audit_wot_web/` holds the unzipped original for owner review; no project files modified during the audit.

## Open questions & assumptions

- Awaiting owner answers: interface language (English vs Spanish), show vs hide phase-2 sidebar links, Lucide CDN vs Unicode icons.
- Owner has not yet approved file modifications; `.audit_wot_web/` may need cleanup approval later.
- Assumed Netlify free tier remains sufficient; re-evaluate if portrait storage grows.
- Sandbox lacks Netlify CLI, so backend runtime behavior verified by code inspection only.