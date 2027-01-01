# CLAUDE.md: RoadKin

Read this first in every session. Keep it short; details live in `docs/`.

## What we are building
RoadKin is a motorcycle riders' app with five tabs (Home · Quest · Ride · Map · Pitstop) and SOS on every screen. Riders add friends (mutual requests by name, @handle, QR or invite link), ride and chat in groups, keep their bikes in a Garage with service reminders and one **main bike** (its type is the Ride button's icon), post ride-outs (short or long), record rides (own km goals as rings, a year calendar) and ride routes from a library, do quests along set routes with GPS- and photo-verified check-ins, challenge friends, earn points and badges (never for speed), find services at Pitstop (places to eat and stay, moto schools, instructors, shops, rentals, bike services, tow), share road reports, and ask for help by category (accident, breakdown, out of fuel). An admin area manages quests, routes, challenges, badges, partners and reports. Later: riders' own routes and quests, weather, spending points on rewards, touring, native apps.

- Product plan, releases and milestones: `docs/PROJECT_PLAN.md` (replanned and approved 8 Dec 2026; milestone dates, pace check and beta stages in §3, decisions and their log in §10)
- Architecture, data model, security: `docs/ARCHITECTURE.md`
- Visual design system and navigation: `docs/DESIGN.md`
- Live tests waiting for the owner: `docs/TESTING_QUEUE.md`
- Feature backlog with stable IDs (RK-001…RK-251): `docs/FEATURES.md`
- Target screens: the team's newer prototype, `docs/inputs/netlify-prototype/`, next to the team's sketches. `docs/inputs/` is local only and git-ignored: it is colleagues' work and the repo is public, so never commit it or copy its images or code into the repo (one exception, decided by the project owner on 29 Dec 2026: the small copies of the drawings in `pitstop-art/` that `npm run pitstop-art` makes; never the originals). If it's missing, ask the user; DESIGN.md and PROJECT_PLAN.md §2 and §8 describe it. Where it and our docs differ, the docs win.
- The look (tokens, type, components): `prototype/index.html`, the first prototype; its fonts were replaced by Unbounded and Onest (D70, DESIGN.md §3)

## Stack (decided)
- Front end: React + TypeScript + Vite, installable PWA (`vite-plugin-pwa`), React Router, i18next.
- Back end: Supabase (Postgres + PostGIS, Auth with TOTP MFA for staff, Storage, Realtime, Edge Functions, pg_cron). No custom server.
- Maps: MapLibre GL JS with OpenFreeMap tiles (no key). Places come from our own OpenStreetMap extract of Latvia, never from public Overpass servers. "© OpenStreetMap contributors" on every map (in full when it opens, then folded into (i)) and at the end of every list of its places.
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
  - `npx supabase db push --remote`: apply migrations to the hosted project (Claude Code runs additive ones, after `npm run dump:live`; see How to work)
  - `npx supabase gen types typescript --remote > src/lib/database.types.ts`: regenerate DB types after a push
  - `npx supabase db query --remote --read-only "<sql>"`: read-only checks against the hosted project
- `npm run build:android`: the page for the Android test app, copied into `android/`; the APK itself is built by `.github/workflows/android.yml` (no Android SDK here), download with `gh run download` into `builds/` (git-ignored)
- `npm run dump:live`: saves every row of our own tables on the hosted project into `backups/` (git-ignored, personal data, never shared); first deletes copies older than 14 days, never the newest
- `gh pr create`, `gh pr checks <number> --watch`: open a pull request and follow its CI (`gh` is signed in as the repo's owner; see Guardrails)

## How to work in this repo
- Build continuously (D75, 17 Dec 2026): tasks back to back in the plan's order, one PR each, no stops for live tests. Each task adds its live-test steps to `docs/TESTING_QUEUE.md` with the version; a failed live test becomes a bug task and goes before new features.
- Decisions: take the recommendation, record it in the decision log marked "pending review" and carry on. **Stop and ask** for a new privacy or safety rule (positions, SOS, chat, minors, what other riders can see) and for anything that needs the owner's accounts, money or devices.
- Migrations on the hosted project: `npm run dump:live` first, then `npx supabase db push --remote` for additive ones (new tables, columns, functions, triggers, rules that restrict), then verify read-only. **Stop and ask** before one that deletes or changes existing data, or loosens who can read or write something.
- The `notify` Edge Function (pushes): when a merged change touches `supabase/functions/notify/`, Claude Code redeploys it once CI is green on main, `npx supabase functions deploy notify --remote --no-verify-jwt --use-api`, and says so in the daily summary (18 Dec 2026). The same for `chat-photo-cleanup` (24 Dec 2026, `npx supabase functions deploy chat-photo-cleanup --remote --no-verify-jwt --use-api`): it decides from the database only what to delete (chat photos; from M10 task 5 also photos of check-ins a review rejected 30 days before), has its own secret (Claude Code makes and sets it, shown to nobody) and logs counts only; after each deploy, a call without the secret must get 401 and a dry run on the live project must find nothing in use. The same for `reported-photo` (24 Dec 2026, `npx supabase functions deploy reported-photo --remote --no-verify-jwt --use-api`): no secret of its own, logs counts only, a call without a valid session must get 401.
- Once a day, a short summary for the owner: what's merged, Edge Functions redeployed, the testing queue, pending decisions, what is blocked on the owner.
- Reference feature IDs in commits and PRs: `feat(quests): GPS check-in (RK-176)`.
- Database changes only through SQL migrations in `supabase/migrations/`. Never edit the live schema by hand. Removing a column is expand/contract: the app stops using it on `main` first, then a migration drops it.
- Every new table gets Row Level Security enabled and explicit policies in the same migration.
- All user-facing text goes through i18next, in English, Latvian and Russian (`src/i18n/{en,lv,ru}.json`). No hard-coded UI strings. Tests check that every language file has the same keys and `{{placeholders}}` as `en.json`, and every plural form its language needs.
- Counts always use `{{count}}` and plural keys (`_one`, `_other`; Latvian adds `_zero`; Russian `_one`, `_few`, `_many`, `_other`), never one text for every number.
- Milestone numbers changed on 5 and 8 Dec 2026 (table in PROJECT_PLAN.md §4): older commits, migrations and comments use old ones. The Pitstop tab was called Apex until M3 task 6.
- Product words that may be renamed (the app's name, "Friends", "Pitstop") appear to users only through the i18n files; code and database identifiers (`kin_links`, `KinScreen`, `kin.*` error codes) keep the old name "Kin". On screen a rider's `handle` is a "nickname" (LV "segvārds", RU "ник"), the @ only on an actual one, like @janis.b; code, database and older docs say handle. Database errors are codes (`kin.handle_taken`) that the app translates. Exceptions only where i18n can't reach: `index.html`, the PWA manifest, email templates.
- Mobile first: design and test at 390×844. Touch targets ≥ 44 px.
- Use the design tokens in `src/styles/tokens.css`; never hard-code colours.
- Keep components small; data access lives in `src/lib/api/*`, not in components.

## Guardrails
- Claude Code creates pull requests and, since 17 Dec 2026 (D75), merges its own with a merge commit once CI is green. It never pushes to main and never deletes branches without the owner's explicit OK; GitHub deletes a pull request's branch once it is merged (turned on by the owner, 23 Dec 2026). As long as `.claude/settings.json` denies `gh pr merge`, it doesn't merge at all, by any route: only the owner changes that rule.
- Never commit secrets. `.env.local` is git-ignored. Only `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_VAPID_PUBLIC_KEY` may reach the browser; the service-role key is used only in Edge Functions / CI secrets.
- Location data is personal data (GDPR). Store the minimum, honour visibility settings in RLS, and support export and delete (RK-027, RK-028). Check-ins store the distance to the checkpoint, not the rider's position; recorded tracks are kept 30 days, then only totals. Anyone but the rider sees a track without any part within 500 m (straight line) of its start or end, nor its first and last 500 m along the route, unless the rider turns that off ("Hide ride start and end near home"); no home address is ever asked for or stored. Real GPS tracks for testing: only with that rider's OK, the first and last km cut off, never in the repo.
- Medical info (blood type, medical notes) is GDPR special-category data: it stays on the rider's phone and never reaches Supabase, logs, analytics or exports. Emergency contacts are third parties' data: owner only, used only for SOS.
- In riding mode (Start ride on the Ride tab, a joined ride-out's time, from M8 a recording), only safety alerts may interrupt (push or banner). It ends at midnight or after 10 hours, except while a recording runs; a recording always stops by itself: on the web after 30 minutes without moving; in the Android app it rests after 15, carries on when the rider does, and ends after 3 hours (D97). The server holds everything else, so it works with the app closed: notifications wait in the inbox, messages in their chats, and the rider gets one summary at the end. Nobody else can tell that a rider is riding.
- Every rider-owned Storage file sits under `<rider id>/` (account deletion relies on it), and photos are re-encoded on the phone so no EXIF or GPS leaves it.
- SOS always shows "Call 112" and never implies RoadKin replaces emergency services. Call 112 comes first only for an accident or when someone may be hurt; breakdown and out-of-fuel requests ask friends (from R2 also helpers nearby) for help without emergency wording. An SOS goes only to the people the rider allows in "Who receives my SOS", and the sheet says who before sending. It works for every rider, also a suspended one, and is never refused for a daily limit: an account that sends more than 5 a day is flagged for a moderator instead (D76). Emergency contacts are told who added them and can opt out; an SOS goes only to those who haven't.
- Quest check-ins are validated server-side (PostGIS, the stop's radius, at most 200 m, less the reading's error, at most 50 m; accuracy ≤ 100 m; D92) and need a photo taken in the app's own camera at the checkpoint (no gallery uploads). Never trust a client-sent "done" flag.
- Nothing rewards or shows speed (RK-150): no speed or average speed anywhere (friends see a ride's km, not its time), no races, timed challenges or rankings by km or time, no ride-time goals, no badges for km in one day, night riding or daily streaks, no radar or speed-camera layer, report or warning. Km goals are the rider's own and earn nothing; a missed week is never shown as a failure, and the off-season pause is respected (also by R2's streaks, which count weeks, never days).
- No live rider positions in the web app: no riders on the map, no "riding nearby", nobody's position shown to others (SOS sends the sender's place to the people alerted; from M9b, D83, a rider's own one-off pin in a chat, sent only by their tap, deleted after 3 hours). Native only. A ride-out's meeting point is a pin, never "my location"; before joining, riders see only the town it is in or near, worked out from the ride's 2 km area, never from the pin (D73).
- Points live in an append-only ledger written only by security-definer functions: no updates, no deletes (except the account-deletion cascade); corrections are new rows with a note.
- Admin rights are enforced in the database: RLS through `private.is_admin()`, which also needs MFA (`aal2`). Staff roles are granted with SQL on the dashboard, never in a migration or anywhere in the repo, which also never names moderators or admins. Every admin-managed table writes to the audit log.
- Blocks are enforced in the database (RLS and functions), everywhere: a blocked rider never finds, requests or sees the blocker, their rides, messages, challenges or help requests. A declined friend request is never shown to the sender, by any screen or API answer. A rider the leader declined, removed or blocked gets the same signal and the same answers about the ride ("can't be opened"), so a block never shows (D74).
- Groups and chat: membership decides in the database, and losing it ends the chat and the group's rides at once. Direct messages only between friends, and any rider can turn them off; the database checks both on every message. Message text, pins and photos never go into push, Realtime payloads or logs (D83: pins and photos from M9b, direct messages first, groups behind an admin switch; at most 30 photos a rider a day). Staff read only what was reported. Every way one rider reaches another needs Report, Block and a limit, and checks `private.may_post`.
- No phone-contact import (GDPR). Who can find a rider is their own choice ("Who can find me", asked once); by default strangers can't search for them.
- Ask before adding a new paid service or a new third-party API key.
