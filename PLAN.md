# Development plan

## Architecture
- Static frontend in `public/` (plain HTML/CSS/ES modules, fantasy theme from the original `theme.css`/`common.js` uploads).
- One Netlify Server (Hono) in `netlify/server/` handling every `/api/*` route.
- Netlify Database (Postgres + Drizzle) for all campaign records; Netlify Blobs (`campaign-media` store) for images and, later, documents.
- Netlify Identity (invite-only) for the Dungeon Master; the server checks every DM token itself.
- Players read only `published` rows through whitelist serializers; an optional access code (signed httpOnly cookie) can gate the player site.
- Every entity has `visibility`: private → pending → published.

## Milestones
1. **Phase 1 backend: done.** Schema and migration (settings, dm_users, characters, sessions, session_characters, activity_log), DM API (dashboard, character/NPC CRUD with portraits, session CRUD with attendance, publishing, campaign settings, player access code, JSON export), player API, image endpoint. Tested against a local Postgres.
2. **Phase 1 frontend: next.** Landing page, DM sign-in (`@netlify/identity`), DM dashboard, Characters & NPCs pages, Sessions editor, Player Website Management. Player site: home, party, NPCs, journal, session pages, access-code screen. The site currently serves a placeholder page.
3. **Phase 2:** locations and maps, factions and relationships, quests, timeline/events, items, links between entities, an expanded publishing queue.
4. **Phase 3:** document library (upload, text extraction, page-referenced chunks, search/embeddings), AI assistant with source-authority labels, session-note analysis that produces change proposals the DM must approve.
5. **Phase 4:** adaptation manual ingestion, D&D Conversion Workshop (original vs. adapted, source/page, official/inferred/homebrew, approval status).
6. **Phase 5:** generators (nothing auto-published), map tools, session prep, a more polished player site.
