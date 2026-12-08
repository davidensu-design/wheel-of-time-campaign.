# Agent notes
Read `PLAN.md` first for status and next milestones.

- `db/schema.ts`: Drizzle schema. Migrations live in `netlify/database/migrations/` (generate them; never hand-edit applied ones).
- `netlify/server/index.ts`: Hono app on `/api/*`. `routes/dm.ts` is the DM API, `routes/public.ts` the player API. `lib/auth.ts` handles Identity token verification, DM authorization (role dm/admin, the dm_users table, or the first user claims the dashboard), and the player access code. `lib/serialize.ts` holds the public whitelists. `lib/validate.ts` has `pick()` for body validation.
- Local imports use `.ts` extensions, because Node runs the TypeScript directly.
- Security rules: public routes must filter `visibility = 'published'` AND pass rows through the `public*` serializers. Never add DM-only fields to them. DM writes require a Bearer token (the cookie is accepted only on GETs, to block cross-site request forgery).
- Every new entity must get `visibility`/`publishedAt` and appear in the publishing endpoints.
- AI features must create proposals that need DM approval, never write data directly. Unverified rules must be marked pending, inferred or homebrew.
- Frontend: plain ES modules in `public/`, reusing the original theme tokens (charcoal, parchment, gold, burgundy; Cinzel/Cormorant/Inter).
