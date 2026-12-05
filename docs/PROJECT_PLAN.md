# RoadKin: project plan

## 1. Vision
A riders' app that makes every free day a good ride and no rider truly alone: plan or join a ride in a few taps, turn rides into quests with friends, and get help fast when something goes wrong.

**Primary users:** daily riders (short after-work rides), touring bikers (multi-day, cross-border), riding groups, new riders. **Secondary:** trusted persons (family), business partners (garages, roadhouses, guesthouses), RoadKin moderators.

**Business model (R3):** free core app + a 2-week Premium pass for €5–7 (RK-018) + partner listings and featured places.

## 2. Scope and releases
Full backlog with IDs: `FEATURES.md`.

| Release | Theme | Stories | Goal |
|---|---|---|---|
| R1 Core | Accounts, Kin, ride-outs, quests, map, SOS, community safety | 53 | A real group of testers can sign up, post and join rides, do quests and use SOS |
| R2 Touring | Route planning, country rules, weather, trip prep, trusted-person check-ins, history | 62 | A touring biker can plan and ride a multi-day, multi-country trip |
| R3 Business | Payments, Premium pass, partner profiles, discounts, bookings | 10 | First revenue |
| Native | Capacitor build: background GPS, group live location, crash detection, turn-by-turn voice, offline maps | 5 | App-store release |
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

### M2. Kin and ride-outs (RK-155…RK-162, RK-106 Block, RK-017 Russian, RK-133, RK-135, RK-146, RK-147, RK-100, RK-102)
Planned 4 Dec 2026. RK-147's "send them a message first" comes with messages (RK-105, M6); RK-146's link to quests comes with M4. Moved out: RK-101 group live location (to Native) and RK-134 suggested loop (to R2). **No live location tracking in M2.** Data model and rules: ARCHITECTURE.md §4–§6.

**Team feedback (5 Dec 2026).** Connecting with Kin must be as simple as on Facebook, Instagram or LinkedIn: our audience is younger riders, and invite codes feel too complicated. Kin becomes a **mutual request** (send a request, the other rider accepts), not a one-way follow, because Kin see Kin-only rides. Added: @handles, a "Who can find me" setting, search, rider profiles, a personal QR code, "Riders you've ridden with" suggestions, incoming and outgoing requests, limits against request spam, and **Block, moved here from M6** (RK-106; Report stays in M6). Invite links stay for friends not on RoadKin yet and now start a normal request. Existing Kin links and open invites are kept. **No phone-contact import** (GDPR). The map picker (now task 7) was paused for this; tasks 4 and 6 below are new. Decisions O–W agreed 5 Dec 2026 (O with one change: typing a rider's full @handle finds `link` riders too). User-facing words such as the app's name and "Kin" live only in the i18n files, since both may be renamed.

**Russian (5 Dec 2026).** Russian becomes the third language (decision D1) in a task of its own before the Kin screens, so every new screen is built in English, Latvian and Russian from the start. Tasks were renumbered: task numbers in comments of earlier migrations are those of their day (their "M2.5" is now task 6, their "M2.10" task 13).

Decisions (4 Dec 2026):
- **A. Kin in M2, minimal**: invite links and codes only (task 1). *Replaced on 5 Dec 2026 by the team feedback above and decisions O–W.*
- **B, C.** RK-101 → Native, RK-134 → R2 (see above).
- **D. "Nearby" = any signed-in rider** in M2, not only verified riders. When verification arrives (M5), decide whether joining non-Kin rides needs it.
- **E. Joining**: Kin join a Kin ride instantly; on `nearby` and `everyone` rides a rider requests and the leader accepts or declines.
- **F. Exact meeting point**: only the leader and joined riders, whatever the visibility (Kin too: they get it with one tap).
- **G. Approximate area**: the meeting point snapped to a grid of about 2 km; distances to non-members in whole km, measured from the area.
- **H. Public link preview**: only `everyone` rides, only by link (never listed); a signed-out visitor sees the approximate card and the leader's **first name only** (no photo, no bike), and signs in to join.
- **I.** Riders who can see a ride-out see its leader's name, photo and bike even if the leader's profile is private; the form says so.
- **J. Joined riders before you join** (RK-147): those with public profiles by name, the rest as "+N riders". Members see all members. In the database (4 Dec 2026): riders who haven't joined get the joined count and only the rows of joined riders whose profiles they may see anyway (public, or their Kin); a private-profile member's row and id are never exposed to them. Since M2.4 (5 Dec 2026), "public" means a public profile whose owner is findable by everyone (decision O), and a member who blocked the reader is never shown.
- **K. Maps**: MapLibre GL JS with **OpenFreeMap** tiles (free, no account, no key), brought forward from M3 for the meeting point picker (settles D3). **Every map shows the OpenStreetMap attribution** ("© OpenStreetMap contributors", linking to the copyright page), as the ODbL requires, plus OpenFreeMap's credit.
- **L.** No "My location" meeting point preset; a pin within about 300 m of the phone's current position gets a "meet at a public place" hint (checked on the phone, not stored).
- **M. Old ride-outs**: out of the feed 30 min after departure (cancelled: at once); members see them until 12 h after departure; a nightly job deletes them 30 days after departure or cancellation.
- **N. Limits**: up to 3 upcoming ride-outs per leader; departure within 14 days; 2–15 riders including the leader; note up to 280 characters.
- **Links that leave the app** (ride-out shares, Kin invites) must answer HTTP 200 on GitHub Pages, where deep links like `/roadkin/ride-out/<id>` come from `404.html` with status 404 and link previews may fail. They point at the app's root with a parameter: `/roadkin/?ride=<id>` and `/roadkin/#kin=<code>` (ARCHITECTURE.md §6, Links that leave the app).

Kin requests (decided 5 Dec 2026; details in ARCHITECTURE.md §4–§6):
- **O. "Who can find me"** (`findable_by`): `everyone` (partial @handle and name search, plus everything below), `link` (typing my full @handle, my personal link or QR, riders I'm on a ride with, "Riders you've ridden with") or `nobody` (no one can find me or send me a request; I can still send requests and invite links). **Default `link`** for existing and new riders (privacy by default, GDPR Art. 25). The "Let riders find me by name" switch (`everyone`) sits on the "Pick your @handle" card.
- **P. Silent decline**: the sender keeps seeing "Requested" until the request expires, 30 days after it was sent. One request to the same rider per 30 days, whether it was declined, withdrawn or expired, so nothing gives a decline away. A request to a rider who already asked you makes you Kin at once.
- **Q. Limits**: 20 requests sent per rolling 24 hours; 60 searches an hour; at most 5 open invites (as now). @handle changes at most once per 30 days.
- **R. Block** (asymmetric, silent): the blocked rider can't find the blocker, open their profile or link, request them or see their rides. The blocker can't request or join the blocked rider's rides and doesn't see them in the feed, but still sees the blocked rider in other leaders' member lists (to avoid them there); the blocked rider doesn't see the blocker there (they count toward "+N"). Blocking ends the Kin link, deletes requests both ways, removes the blocked rider from the blocker's upcoming rides (declined) and takes the blocker off the blocked rider's upcoming rides (left). Nobody is told. Unblocking doesn't bring Kin back. The signed-out public preview can't know who is looking (first name only, decision H).
- **S. Personal QR and link**: a QR request, not instant Kin, so a QR posted online can't make strangers Kin. The link holds an unguessable token, `/roadkin/#rider=<token>`, which the rider can reset.
- **T. Invite links** for friends not on RoadKin yet: opening one (after sign-in) turns it into an incoming request from the inviter, answered like any other. The typed code stays as a small "Got a code?" fallback, because an installed iPhone app opens links in Safari.
- **U. @handles**: 3–20 characters, `a–z`, `0–9`, `_` and `.`, starting with a letter, case-insensitive and unique; reserved names (`roadkin`, `admin`, `support`, `sos`…) refused. Existing and new riders get a generated one (`rider_k7qm4x`) and a "Pick your @handle" card until they change it.
- **V. Suggestions**: riders joined on the same ride as you (leader included) that departed in the last 30 days (rides are deleted after 30 days), not Kin, not blocked either way, `findable_by` not `nobody`.
- **W. No phone-contact import** (GDPR). No "Kin in common" yet (it reveals who knows whom).

Russian (decided 5 Dec 2026):
- **X. Emails in the rider's language.** The app saves the rider's language on the account, in Supabase user metadata (`language`), which the email templates read: at sign-up, after signing in, and when a signed-in rider switches language. A device where the rider never chose a language follows the account instead (a new phone), so signing in never overwrites it with the default. `profiles.language` stays unused for now; M6 (push) reads the metadata or syncs it. Each auth email template picks Russian, Latvian or English from it; a missing or unknown value gets English (5 Dec 2026: simpler than one email in all three languages). A password reset asked while signed out uses the language last saved on the account. A Send Email Hook (our own provider, a new API key) is reconsidered when D9 moves to our own domain.
- **Y. Russian in Oswald and Inter.** Big Shoulders Display and Instrument Sans have no Cyrillic, so in Russian the whole text (Latin letters and digits too) uses Oswald for headings and Inter for body text, never two fonts in one line. Their Latin files join the offline shell (about 77 KB).
- **Z. Wording.** Informal «ты». "Kin" stays in Latin letters and never takes a case ending: a noun around it does («{{name}} теперь в твоём списке Kin», «Удалить {{name}} из списка Kin»). Ride-out «Выезд», Adventure tab «Туры», rider «райдер», @handle «ник», quests «Квесты». Everything else waits for a native speaker in `docs/RU_REVIEW.md`.

Tasks:
1. **Kin links (minimal, RK-155).** `kin_links`, `kin_invites`; invite by link or code, see who sent it, accept, list, remove; accepted Kin read each other's profiles. Looking at an invite and accepting one both need sign-in, and their failed tries share one limit of 10 an hour, so neither can be used to guess codes. **Done 4 Dec 2026** (live two-account test passed).
2. **Ride-out tables and read rules.** `ride_outs`, `ride_meeting_points`, `ride_members`, the visibility helper, RLS, the read functions (feed, detail, mine, members, public preview); pgTAP for every row of the visibility table and for decision J's member rows.
3. **Write rules.** Functions to post, edit, cancel, request, leave, accept or decline, and remove a rider (the leader; the rider becomes declined, loses the exact meeting point at once and can't ask again); limits, with the 3-upcoming limit under a per-leader lock; capacity under concurrent joins; instant Kin joins, no re-request after a decline; a new time or meeting point clears every member's "Got it"; direct writes refused. pgTAP races over two real connections (dblink, tests only) for the last place and for two posts at once.
4. **Kin requests and Block: database** (RK-155…RK-162, RK-106; added 5 Dec 2026, team feedback). Built 5 Dec 2026 (`*_kin_requests.sql`); a public profile is now listed to every rider only when its owner is findable by everyone, so "Who can find me" can't be got round by reading the table. One migration: @handles and `findable_by` on `profiles`; `kin_requests`, `rider_blocks`, the personal link token; search, requests, answers, withdraw, suggestions, block and unblock as functions; blocks honoured by the profiles, ride-out and member read rules; invites now open a request; the nightly job also clears old requests. Existing Kin links and open invites kept; the app on `main` keeps working after the push (old functions stay until task 6 ships). pgTAP for every rule, and a dblink race for the daily limit. **Done 5 Dec 2026** (pushed to the hosted project; existing Kin link, invites and profiles checked).
5. **Russian as a third language** (RK-017, decisions D1, X–Z; added 5 Dec 2026). `src/i18n/ru.json` with every key and Russian plural forms (one, few, many, other) for every count; the switch EN | LV | RU; every screen checked at 390×844 in all three languages, signed in and signed out; Russian text in Oswald and Inter, with a test that every character in every language file has an offline font; auth emails in the rider's language (decision X), redesigned as branded HTML emails whose subject starts with the code, then a live email test; `docs/RU_REVIEW.md` lists the Russian a native speaker should check.
6. **Kin requests and Block: app** (same IDs as task 4). Garage › Kin: My Kin, Requests (badge), Find (search and suggestions), My QR (show and scan); a rider profile screen; "Add as Kin" on ride member lists; Block and Garage › Blocked riders; "Pick your @handle" and "Who can find me". Requests arrive live (Realtime). Then a live two-phone test. A later migration drops the old `accept_kin_invite` (contract step).
7. **Map point picker.** MapLibre + OpenFreeMap, loaded only when opened; tap or drag a pin; attribution; the "near you now" hint. M3 reuses it. *(Restated 5 Dec 2026, paused for tasks 4–6.)*
8. **Post, edit and cancel a ride-out** (RK-133): the prototype's form with preview; who-sees-it notice; Home "Your ride-out is live"; "Ride again" (RK-135).
9. **Feed, ride page, joining** (RK-146, RK-147): Home "Ride-outs near you" (Kin rides first, then within 50 km, by departure); "≈ N km away"; pick an area on the map if location is denied; join / request / leave / full; "Add as Kin" on the rider list.
10. **Leader and member views** (RK-100, RK-102): accept or decline; meeting name and point plus a Directions link to the phone's maps app; "Plan changed" until "Got it"; who has confirmed; "Move meeting point" until 12 h after departure.
11. **Realtime.** Requests, joins, leaves, cancellations and meeting point changes arrive live with in-app toasts (push: M6). Then the live two-phone test.
12. **Share card** (prototype UI): story and post formats, EN/LV/RU caption, WhatsApp / Telegram / X and the system share sheet; "Hide exact meeting point" on by default; only `everyone` rides carry a link (`/roadkin/?ride=<id>`), which a signed-out visitor opens as the public preview.
13. **Cleanup and docs.** Nightly deletion job with pgTAP; ARCHITECTURE.md updated to what was built; note for the M8 privacy policy.

Done when: two phones can find each other (by @handle or QR), become Kin by request, block, and post, find and join each other's ride and see the member list update live.

### M3. Map and places (RK-005, RK-073, RK-076, RK-015)
1. MapLibre map with OpenFreeMap tiles (the M2 picker's setup and attribution); user position; clustering.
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

### M6. Community safety and notifications (RK-105, RK-106 Report, RK-108, RK-122, RK-123)
1. 1:1 messages between verified riders (honouring blocks from M2).
2. Report; moderator queue (role-based, simple admin page). Block moved to M2 tasks 4 and 6 (team feedback, 5 Dec 2026).
3. Notification settings, "riding mode" mute for non-urgent notifications.
4. Web push (PWA) for ride-out requests, challenge invites and SOS.

### M7. Weather and polish
1. Weather screen with a real forecast API (choose provider; LVĢMC or Open-Meteo to evaluate).
2. FAQ + contact support (RK-131, RK-132).
3. Accessibility pass, performance budget, error states, empty states.

### M8. Beta
1. Seed real Latvian quests and places; privacy policy and terms. The policy says what stays after an account is deleted: Supabase's own logs and backups, until they expire (ARCHITECTURE.md §6). It also says that an email sign-up never confirmed and never signed in is deleted, with its empty profile, 7 days after the latest sign-up (nightly job, M1 task 7); signing up again later starts a new account. And for ride-outs (M2): the rider's location is never stored, only the meeting point the leader picks; non-members see a 2 km area; ride-outs are deleted 30 days after departure or cancellation; Kin invites expire after 7 days. And for Kin (M2 tasks 4 and 6): who can find a rider by @handle or name ("Who can find me", default: by their full @handle, link or QR only); Kin requests are kept 30 days, then deleted; blocks are kept until the rider unblocks or deletes the account; no phone contacts are read.
2. Decide the minimum age (16+ proposed; Latvia's age of digital consent is 13) and state it in the terms and at sign-up.
3. Invite 20–50 testers; collect feedback in GitHub Issues.

### Later (not scheduled)
- Export my data (RK-028, Could): a JSON download of everything RoadKin holds about the rider (profile, photo, and later rides, quests and contacts). It can reuse the "every file of a rider" list from account deletion.

## 4. Open decisions
| # | Question | Default if not decided |
|---|---|---|
| D1 | Languages: backlog says LV, LT, ET, EN; prototype had RU | **Decided 5 Dec 2026: EN, LV and RU** from M2 task 5 (decisions X–Z); LT and ET later, when copy is ready |
| D2 | Public or private GitHub repo | Public (free GitHub Pages) |
| D3 | Map tiles provider | **Decided 4 Dec 2026: OpenFreeMap** (free, no account or key) with MapLibre GL JS, from M2; OpenStreetMap attribution on every map |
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
