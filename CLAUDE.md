# CLAUDE.md: RoadKin

Read this first in every session. Keep it short; details live in `docs/`.

## What we are building
RoadKin is a motorcycle riders' app with five tabs (Home · Quest · Ride · Map · Apex) and SOS on every screen. Riders add friends (mutual requests by name, @handle, QR or invite link), keep their bikes in a Garage with service reminders, post ride-outs (short or long) and record rides, do quests along set routes with GPS- and photo-verified check-ins, challenge friends, earn points and badges (never for speed), find partners (moto schools, instructors, shops, rentals, bike services), share road reports, and ask for help by category (accident, breakdown, out of fuel). An admin area manages quests, challenges, badges and partners. Later: chat and groups, spending points on rewards, touring, native apps.

- Product plan, releases and milestones: `docs/PROJECT_PLAN.md` (replanned 5 Dec 2026)
- Architecture, data model, security: `docs/ARCHITECTURE.md`
- Visual design system and navigation: `docs/DESIGN.md`
- Feature backlog with stable IDs (RK-001…RK-219): `docs/FEATURES.md`
- Clickable prototype (the look): `prototype/index.html`
- Team sketches (app structure, Settings screens): `docs/inputs/`, local only and git-ignored. They are colleagues' work and the repo is public: never commit them or copy their images into the repo. If they're missing, ask the user; PROJECT_PLAN.md §2 and §8 describe them.

## Stack (decided)
- Front end: React + TypeScript + Vite, installable PWA (`vite-plugin-pwa`), React Router, i18next.
- Back end: Supabase (Postgres + PostGIS, Auth with TOTP MFA for staff, Storage, Realtime, Edge Functions, pg_cron). No custom server.
- Maps: MapLibre GL JS with OpenFreeMap tiles (no key); OpenStreetMap attribution on every map.
- Tests: Vitest (unit), Playwright (end-to-end, phone viewport), pgTAP (database).
- Hosting: GitHub Pages via GitHub Actions (static build). Supabase hosts data.
- Later: Capacitor wrap for App Store / Google Play (background GPS, push, crash detection).

## Commands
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
- Reference feature IDs in commits and PRs: `feat(quests): GPS check-in (RK-176)`.
- Database changes only through SQL migrations in `supabase/migrations/`. Never edit the live schema by hand. Removing a column is expand/contract: the app stops using it on `main` first, then a migration drops it.
- Every new table gets Row Level Security enabled and explicit policies in the same migration.
- All user-facing text goes through i18next, in English, Latvian and Russian (`src/i18n/{en,lv,ru}.json`). No hard-coded UI strings. Tests check that every language file has the same keys and `{{placeholders}}` as `en.json`, and every plural form its language needs.
- Counts always use `{{count}}` and plural keys (`_one`, `_other`; Latvian adds `_zero`; Russian `_one`, `_few`, `_many`, `_other`), never one text for every number.
- Product words that may be renamed (the app's name, "Friends", "Apex") appear to users only through the i18n files; code and database identifiers (`kin_links`, `KinScreen`, `kin.*` error codes) keep the old name "Kin". Database errors are codes (`kin.handle_taken`) that the app translates. Exceptions only where i18n can't reach: `index.html`, the PWA manifest, email templates.
- Mobile first: design and test at 390×844. Touch targets ≥ 44 px.
- Use the design tokens in `src/styles/tokens.css`; never hard-code colours.
- Keep components small; data access lives in `src/lib/api/*`, not in components.

## Guardrails
- Never commit secrets. `.env.local` is git-ignored. Only `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_VAPID_PUBLIC_KEY` may reach the browser; the service-role key is used only in Edge Functions / CI secrets.
- Location data is personal data (GDPR). Store the minimum, honour visibility settings in RLS, and support export and delete (RK-027, RK-028). Check-ins store the distance to the checkpoint, not the rider's position; recorded tracks are kept 30 days, then only totals. Anyone but the rider sees a track without its first and last 500 m unless the rider turns that off ("Hide ride start and end near home"); no home address is ever asked for or stored.
- Medical info (blood type, medical notes) is GDPR special-category data: it stays on the rider's phone and never reaches Supabase, logs, analytics or exports. Emergency contacts are third parties' data: owner only, used only for SOS.
- While a ride is being recorded, only safety alerts may interrupt (push or banner); everything else waits in the inbox.
- Every rider-owned Storage file sits under `<rider id>/` (account deletion relies on it), and photos are re-encoded on the phone so no EXIF or GPS leaves it.
- SOS always shows "Call 112" and never implies RoadKin replaces emergency services. Call 112 comes first only for an accident or when someone may be hurt; breakdown and out-of-fuel requests ask friends and nearby helpers for help without emergency wording. An SOS goes only to the groups the rider allows in "Who receives my SOS", and the sheet says who before sending.
- Quest check-ins are validated server-side (PostGIS, 200 m radius, accuracy ≤ 50 m) and need a photo taken in the app's own camera at the checkpoint (no gallery uploads). Never trust a client-sent "done" flag.
- Nothing rewards or shows speed (RK-150): no speed in recorded rides, no timed challenges or rankings, no badges for km in one day or daily streaks, no radar or speed-camera warnings.
- Points live in an append-only ledger written only by security-definer functions: no updates, no deletes (except the account-deletion cascade); corrections are new rows with a note.
- Admin rights are enforced in the database: RLS through `private.is_admin()`, which also needs MFA (`aal2`). Staff roles are granted with SQL on the dashboard, never in a migration or anywhere in the repo. Every admin-managed table writes to the audit log.
- Blocks are enforced in the database (RLS and functions), everywhere: a blocked rider never finds, requests or sees the blocker, their rides, challenges or help requests. A declined friend request is never shown to the sender, by any screen or API answer.
- No phone-contact import (GDPR). Who can find a rider is their own choice ("Who can find me", asked once); by default strangers can't search for them.
- Ask before adding a new paid service or a new third-party API key.
