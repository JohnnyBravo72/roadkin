# RoadKin: project plan

## 1. Vision
A riders' app that makes every free day a good ride and no rider truly alone: plan or join a ride in a few taps, turn rides into quests with friends, and get help fast when something goes wrong.

**Primary users:** daily riders (short after-work rides), touring bikers (multi-day, cross-border), riding groups, new riders. **Secondary:** trusted persons (family), business partners (garages, roadhouses, guesthouses), RoadKin moderators.

**Business model (R3):** free core app + a 2-week Premium pass for €5–7 (RK-018) + partner listings and featured places.

## 2. Scope and releases
Full backlog with IDs: `FEATURES.md`.

| Release | Theme | Stories | Goal |
|---|---|---|---|
| R1 Core | Accounts, ride-outs, quests, map, SOS, community safety | 47 | A real group of testers can sign up, post and join rides, do quests and use SOS |
| R2 Touring | Route planning, country rules, weather, trip prep, trusted-person check-ins, history | 61 | A touring biker can plan and ride a multi-day, multi-country trip |
| R3 Business | Payments, Premium pass, partner profiles, discounts, bookings | 10 | First revenue |
| Native | Capacitor build: background GPS, crash detection, turn-by-turn voice, offline maps | 4 | App-store release |
| Later | "Could" stories | 32 | Parked |

## 3. Release 1 milestones
Each milestone ends with working, deployed software. Do them in order. One Claude Code session per task is a good size.

### M0. Foundations
**Done 30 Nov 2026.**

Tasks:
1. Scaffold Vite + React + TS; ESLint, Prettier, Vitest, Playwright.
2. Port design tokens and fonts from `prototype/index.html` into `src/styles/tokens.css` (see `DESIGN.md`).
3. App shell: phone layout, bottom tab bar (Home, Quest, Ride out, Map, Adventure), compact red SOS pill top right, level with each screen's first row once the rider is in the app (hold 2 s to open; not on the intro or Sign in, which ends with an "Emergency? Call 112" link instead), routing with back history, toast, bottom sheet.
4. i18next with EN + LV; language switch persisted.
5. PWA manifest, icons from `prototype/img/logo.png`, offline shell.
6. GitHub Actions: lint + test on PR; build + deploy to GitHub Pages on `main`.

Done when: the empty shell is live on GitHub Pages, installable on a phone, switching EN/LV.

### M1. Supabase and accounts (RK-021…027, RK-029, RK-032, RK-154)
**Done 4 Dec 2026** (git tag `m1`).

1. Create Supabase project; `supabase init`, link, first migration with `profiles` (+ PostGIS extension).
2. Auth: email + password, magic link, Google OAuth; password reset; sign out everywhere.
3. Onboarding intro (3 screens) on first launch.
4. Profile: name, photo (Storage), bike model, fuel range, location visibility setting.
5. Delete account (RK-027): from the Garage, confirmed by typing a word; the Edge Function `delete-account` removes the rider's Storage files, the auth user and, with it, the profile. Export of my data is a separate, later line (see Later below).
6. Contract step for profile photos: once the app from task 4 is live (deployed from `main`), a migration drops `profiles.avatar_url`, unused since `avatar_path` replaced it. Update the pgTAP test that checks it still exists (`supabase/tests/avatars.test.sql`), the column lists in ARCHITECTURE.md §4 and §5, and regenerate `src/lib/database.types.ts`.
7. Nightly cleanup of abandoned sign-ups: a `pg_cron` job (built into Supabase, no extra cost) deletes accounts that were never confirmed and never signed in, 7 days after the latest sign-up (signing up again restarts the 7 days); their empty profile goes with them (they can't have uploaded files). Google accounts, confirmed accounts and anyone who has ever signed in are never touched; nor are invited, SSO or anonymous accounts, or any that own a Storage file. A second job keeps 30 days of pg_cron's run history. Migration with pgTAP tests; the privacy policy (M8) mentions it. Signing up again later simply starts a new account.
8. Finish an abandoned sign-up (RK-154): signing up again with an address whose account was never confirmed sends a new code and opens the code step, also within Supabase's one-minute wait between emails (the code step then counts down instead of showing an error). The password chosen this time is the one that works after confirming. A confirmed address still gets exactly the same answer as a new one, so the app never reveals that an account exists.

Done when: a new user can sign up with Google, edit profile with photo, sign out, reset password, delete the account, and finish a sign-up they abandoned.

### M2. Ride-outs (RK-133…135, RK-146, RK-147, RK-100…102)
1. Tables `ride_outs`, `ride_members`; RLS by visibility (kin / nearby / everyone).
2. Post a ride-out: destination, meeting point (map pick), day + time, pace, group size, learner-friendly, note.
3. Feed "Ride-outs near you" (PostGIS distance query), join / leave, leader accepts or declines requests.
4. Realtime: members list and status update live.
5. Share card + caption to WhatsApp / Telegram / X (prototype already has the UI).
6. Group live location during a ride (opt-in, auto-expires).

Done when: two phones can post, find and join each other's ride and see the member list update live.

### M3. Map and places (RK-005, RK-073, RK-076, RK-015)
1. MapLibre map with OSM-based tiles; user position; clustering.
2. `places` table (fuel, food, stay, garage, viewpoint) seeded for Latvia; filters; place sheet.
3. Rider reports on road sections (gravel, roadworks) with expiry and "still there / cleared" voting.
4. Ratings and comments on places.

### M4. Quests and challenges (RK-137…152 except RK-141)
1. Tables `quests`, `quest_steps` (PostGIS point + radius), `quest_progress`, `checkins`.
2. Accept quest; quest list; detail with steps and distance to each.
3. GPS check-in via RPC `check_in(step_id, lat, lng, accuracy)` that validates `ST_DWithin(… , 200)` server-side and rejects poor accuracy; stamp photo upload.
4. Challenges: invite Kin, deadline, stake (no speed-based rewards), accept/decline, live leaderboard.
5. Progress visibility setting; beginner-friendly flag.

### M5. Safety and SOS (RK-003, RK-087, RK-088, RK-089, RK-104, RK-013, RK-014)
1. Trusted persons (name, phone, email) on profile.
2. SOS: hold-to-send, location as coordinates + Plus Code (+ what3words if licensed), sent to trusted persons (SMS/email via Edge Function + provider) and to verified riders within X km (push / in-app).
3. "Call 112" button always visible (tel: link on device).
4. Rider verification: phone number (SMS OTP) first; driving-licence check later.
5. "I'm OK, cancel SOS" flow; SOS event log.
6. Intro slide 3 (`intro.ridePrepared` in `src/i18n/en.json` and `lv.json`): once SOS really alerts people, switch to "Never ride alone" / "Nekad nebrauc viens": "Hold SOS for 2 seconds to alert your trusted contacts and riders nearby. Life in danger? Call 112 first." / "Turi SOS 2 sekundes, lai brīdinātu savas uzticības personas un braucējus tuvumā. Apdraudēta dzīvība? Vispirms zvani 112." Until then it promises no alerts.

### M6. Community safety and notifications (RK-105, RK-106, RK-108, RK-122, RK-123)
1. 1:1 messages between verified riders.
2. Block and report; moderator queue (role-based, simple admin page).
3. Notification settings, "riding mode" mute for non-urgent notifications.
4. Web push (PWA) for ride-out requests, challenge invites and SOS.

### M7. Weather and polish
1. Weather screen with a real forecast API (choose provider; LVĢMC or Open-Meteo to evaluate).
2. FAQ + contact support (RK-131, RK-132).
3. Accessibility pass, performance budget, error states, empty states.

### M8. Beta
1. Seed real Latvian quests and places; privacy policy and terms. The policy says what stays after an account is deleted: Supabase's own logs and backups, until they expire (ARCHITECTURE.md §6). It also says that an email sign-up never confirmed and never signed in is deleted, with its empty profile, 7 days after the latest sign-up (nightly job, M1 task 7); signing up again later starts a new account.
2. Invite 20–50 testers; collect feedback in GitHub Issues.

### Later (not scheduled)
- Export my data (RK-028, Could): a JSON download of everything RoadKin holds about the rider (profile, photo, and later rides, quests and contacts). It can reuse the "every file of a rider" list from account deletion.

## 4. Open decisions
| # | Question | Default if not decided |
|---|---|---|
| D1 | Languages: backlog says LV, LT, ET, EN; prototype had RU | Start EN + LV, add others when copy is ready |
| D2 | Public or private GitHub repo | Public (free GitHub Pages) |
| D3 | Map tiles provider | Free OSM-based provider, evaluate in M3 |
| D4 | SMS provider for SOS and phone verification | Decide in M5 (costs per SMS) |
| D5 | what3words licence | Plus Code + coordinates in R1; what3words if budget allows |
| D6 | Weather data source | Open-Meteo for build; check LVĢMC terms |
| D7 | App name: RoadKin vs RideKin | RoadKin |
| D8 | When to move Supabase to Pro ($25/mo, no pausing) | Before beta (M8) |
| D9 | Email provider (custom SMTP) and a sending domain: Supabase's built-in email only reaches the project team, 2 emails/hour, and locks the email templates | **Interim (since M1.2): Gmail SMTP** from a dedicated project Gmail account (`smtp.gmail.com:465`, app password stored only in Supabase). Replace with our own domain (about €10–20/year) plus Brevo or Resend on their free tier **before inviting testers**. When switching, raise Supabase's hourly email limit (Authentication → Rate Limits) to fit the new provider's quota: while it is used up, sign-up shows "Too many tries" and can reveal a confirmed account (ARCHITECTURE.md §6, known limitation) |

## 5. Definition of done (every task)
- Works at 390×844 and on desktop; EN and LV strings present.
- RLS policies cover every new table; tested with a second user.
- Unit tests for logic; one Playwright test for each new user flow.
- No console errors; Lighthouse PWA and accessibility checks pass.
- Feature IDs referenced in the commit.
