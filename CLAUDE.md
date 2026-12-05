# CLAUDE.md: RoadKin

Read this first in every session. Keep it short; details live in `docs/`.

## What we are building
RoadKin is a motorcycle riders' app: connect with Kin (mutual requests by @handle, QR or invite link), post a ride-out (destination + departure time) so others can join, GPS-verified quests with friendly Kin challenges, a map of rider-friendly stops and garages, regional riding weather, and an SOS that alerts trusted contacts and verified riders nearby. Later: multi-day touring, country rules, payments and business partners.

- Product plan and milestones: `docs/PROJECT_PLAN.md`
- Architecture, data model, security: `docs/ARCHITECTURE.md`
- Visual design system: `docs/DESIGN.md`
- Feature backlog with stable IDs (RK-001…RK-162): `docs/FEATURES.md`
- Clickable prototype (single HTML file, the design reference): `prototype/index.html`

## Stack (decided)
- Front end: React + TypeScript + Vite, installable PWA (`vite-plugin-pwa`), React Router, i18next.
- Back end: Supabase (Postgres + PostGIS, Auth, Storage, Realtime, Edge Functions). No custom server.
- Maps: MapLibre GL JS with OpenStreetMap-based vector tiles (provider chosen in M3).
- Tests: Vitest (unit), Playwright (end-to-end, phone viewport).
- Hosting: GitHub Pages via GitHub Actions (static build). Supabase hosts data.
- Later: Capacitor wrap for App Store / Google Play (background GPS, push, crash detection).

## Commands (once the app is scaffolded)
- `npm run dev`: local dev server
- `npm run build`: production build into `dist/`
- `npm run test`: unit tests
- `npm run e2e`: Playwright tests
- `npx supabase start`: local Supabase (needs Docker)
- `npm run test:db`: pgTAP database tests in `supabase/tests/` (needs Docker locally; CI runs them on every push)
- Supabase CLI 3 targets the local database unless you pass `--remote` (the linked project, RoadKin):
  - `npx supabase migration list --remote`: which migrations the hosted project has
  - `npx supabase db push --remote`: apply migrations to the hosted project (the user runs it; it may ask for the database password)
  - `npx supabase gen types typescript --remote > src/lib/database.types.ts`: regenerate DB types after a push
  - `npx supabase db query --remote --read-only "<sql>"`: read-only checks against the hosted project

## How to work in this repo
- Work one milestone task at a time (see `docs/PROJECT_PLAN.md`). Before coding, restate the task and its acceptance criteria; after coding, run tests and show what changed.
- Reference feature IDs in commits and PRs: `feat(quests): GPS check-in (RK-145)`.
- Database changes only through SQL migrations in `supabase/migrations/`. Never edit the live schema by hand.
- Every new table gets Row Level Security enabled and explicit policies in the same migration.
- All user-facing text goes through i18next, in English, Latvian and Russian (`src/i18n/{en,lv,ru}.json`). No hard-coded UI strings. Tests check that every language file has the same keys and `{{placeholders}}` as `en.json`, and every plural form its language needs.
- Counts always use `{{count}}` and plural keys (`_one`, `_other`; Latvian adds `_zero`; Russian `_one`, `_few`, `_many`, `_other`), never one text for every number.
- Product words that may be renamed (the app's name, "Kin") appear to users only through the i18n files; code and database identifiers (`kin_links`, `KinScreen`) may keep them. Database errors are codes (`kin.handle_taken`) that the app translates. Exceptions only where i18n can't reach: `index.html`, the PWA manifest, email templates.
- Mobile first: design and test at 390×844. Touch targets ≥ 44 px.
- Use the design tokens in `src/styles/tokens.css`; never hard-code colours.
- Keep components small; data access lives in `src/lib/api/*`, not in components.

## Guardrails
- Never commit secrets. `.env.local` is git-ignored. Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` may reach the browser; the service-role key is used only in Edge Functions / CI secrets.
- Location data is personal data (GDPR). Store the minimum, honour visibility settings in RLS, and support export and delete (RK-027, RK-028).
- SOS must always show "Call 112" and never imply RoadKin replaces emergency services.
- Quest check-ins are validated server-side (PostGIS, 200 m radius). Never trust a client-sent "done" flag.
- Challenges must never reward speed or skipping rest (RK-150).
- Blocks are enforced in the database (RLS and functions), everywhere: a blocked rider never finds, requests or sees the blocker or their rides. A declined Kin request is never shown to the sender, by any screen or API answer.
- No phone-contact import (GDPR). Who can find a rider is their own choice ("Who can find me"); by default strangers can't search for them.
- Ask before adding a new paid service or a new third-party API key.
