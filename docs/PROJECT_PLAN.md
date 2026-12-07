# RoadKin: project plan

## 1. Vision
A riders' app that makes every free day a good ride and no rider truly alone: plan or join a ride in a few taps, turn rides into quests with friends, keep your bikes in shape, and get help fast when something goes wrong.

**Primary users:** daily riders (short after-work rides), riders who like goals (quests, badges), riding groups, new riders, touring bikers. **Secondary:** trusted persons (family), business partners (moto schools, instructors, shops, rentals, bike services), the RoadKin admin and moderators.

**Business model (R3):** free core app; points spent on app options or traded for partner rewards; partner listings; a Premium pass (RK-018).

## 2. New direction (5 Dec 2026)
Two team sketches drive this plan: the app structure (`docs/inputs/structure-2026-12-05.jpg`), which replaces the old navigation and reorders the plan, and the Settings screens (`docs/inputs/settings-2026-12-05.jpg`, §8). They are colleagues' work and stay out of the public repo (`docs/inputs/` is git-ignored): ask the team for them. In short:
- **Five tabs**: Home · Quest · **Ride** (centre) · Map · Apex, with SOS on every app screen. The Adventure tab becomes "Long ride" under Ride; ride-outs live under Ride.
- **Quests** are set routes with checkpoints. A check-in needs server-checked GPS (200 m) **and a photo taken in the app** there. A finished quest makes a card from the rider's photos to share or download. Riders challenge friends to the same quest. Thematic and partner quests now; riders' own quests in R2.
- **Points** (append-only ledger) for quests and challenges; **badges** for km milestones and achievements from rides recorded in the app. Earned from the first release, spent from R3. Never for speed (RK-150).
- **Garage**: several bikes with photos, type, cc, odometer and service schedule; service reminders from the odometer plus km recorded in the app; "bike for today". Fuel range is dropped.
- **Admin area** (admin role, enforced by RLS, with MFA) for quests, challenges, badges and partners, with an audit log.
- **Apex**: partner directory (moto schools, instructors, shops, rent, bike service) and Top lists.
- **Map**: road conditions and rider reports (accident, observation). **No radar or speed-camera warnings** (§7, D30).
- **SOS with categories**: Where, What happened (accident, breakdown, out of fuel, other), Request help. Only an accident (or "someone is hurt") puts Call 112 first; Call 112 is always visible.
- **Friends**: Kin is called "Friends" in the app (D12; `kin` stays in code and database). Name search stays off by default and is asked once at the start (D13). Groups and chat come in R2.
- **Settings** (second sketch, §8): Account and profile, Privacy, SOS and emergency, Ride and recording, Notifications, Units and language, Help and support and About in R1; Map, Connected devices, Appearance and the AI assistant later. New requirements from it: **who receives my SOS**, **only safety alerts while riding**, **ride start and end hidden near home**. Medical info stays on the phone (D35); the sketch's radar settings are dropped (D30).

Kept as built: accounts, profiles, account deletion, Kin requests and blocks (database), ride-outs (database), Russian, PWA, CI. What is reworked or removed: §9.

## 3. Releases
Full backlog with IDs: `FEATURES.md`. Release labels changed on 5 Dec 2026: the old R2 Touring is now **R4**; the old R3 Business is now **R3 Rewards and partners**.

| Release | Theme | Stories | Goal |
|---|---|---|---|
| R1 First release | Five tabs, Settings, friends, garage, ride-outs, recording, quests with photo check-ins, points and badges, admin, Apex, map reports, SOS | 94 | A closed beta of 20–50 riders in Latvia uses every tab for real |
| R2 Community | Chat, groups, own quests, Top bikers and routes, comments, phone verification and login, weather and road feeds | 13 | Riders stay in touch and make the content themselves |
| R3 Rewards and partners | Spending points, partner rewards, Premium pass, payments, partner self-service | 16 | First revenue |
| R4 Touring | Long-ride planner, country rules, trip preparation, trusted-person check-ins | 57 | A touring biker plans and rides a multi-day, multi-country trip |
| Native | Capacitor build: background GPS, live location, crash detection, offline maps, voice in the intercom | 6 | App-store release |
| Later | "Could" stories (AI assistant, smartwatch, GPS unit, light mode, miles…) | 30 | Parked |
| Won't, Removed | Speed-camera warnings; fuel range; a merged story | 3 | Kept so old references make sense |

**Why the first release holds what it does:**
- Every tab of the sketch has something real behind it, so testers judge the new structure as a whole, not a set of "coming soon" screens.
- What the team wants to learn about is new: quests with photo proof, points, badges, the garage and its reminders. They share foundations (bikes, recorded rides, admin, the camera), so they are cheapest built together.
- SOS is on every screen, so its promise can't wait for a later release.
- Points are earned from day one but can't be spent yet. Balances and anti-cheat evidence build up while nothing of value is at stake; spending waits for partner deals, the final terms and stronger checks (R3).
- Left out, each for one big risk or cost of its own: chat, groups, own quests and comments (moderation), money and rewards (payments, fraud, terms), touring (a routing provider and country data to keep up), native features (app stores).
- Proposed target: testers on the road at the start of the 2027 riding season (April).

**Order after R1** (D10): Community, then Rewards and partners, then Touring. R1 already gathers points and partners, so spending them is the natural next step and brings first revenue. Touring needs a routing provider and a lot of country data upkeep.

## 4. Release 1 milestones
Each milestone ends with working, deployed software. Do them in order. One Claude Code session per task is a good size. R1 has about 50 tasks from M3 on.

**Task numbers moved on 5 Dec 2026.** M2 ends with task 5. Its open tasks moved to new milestones; older migrations and comments use the old numbers:

| Old | New | Task |
|---|---|---|
| M2 task 6 (M2.6) | M3 tasks 3–4 | Kin requests and Block: app (now Friends) |
| M2 task 7 | M5 task 1 | Map point picker |
| M2 task 8 | M5 task 2 | Post, edit and cancel a ride-out |
| M2 task 9 | M5 task 3 | Feed, ride page, joining |
| M2 task 10 | M5 task 4 | Leader and member views |
| M2 task 11 | M5 task 5 | Realtime |
| M2 task 12 | M5 task 6 | Share card |
| M2 task 13 (M2.10 in `*_ride_outs.sql`) | M5 task 7 | Cleanup and docs |
| Old M3 Map and places | M11 | Map, rider reports; places become partners |
| Old M4 Quests and challenges | M8–M10 | |
| Old M5 Safety and SOS | M6 | |
| Old M6 Community safety and notifications | M6 (push), M8 (report and moderation), R2 (messages) | |
| Old M7 Weather and polish | R2 (weather), M12 (FAQ, polish) | |
| Old M8 Beta | M12 | |

### M0. Foundations
**Done 30 Nov 2026.**

Tasks:
1. Scaffold Vite + React + TS; ESLint, Prettier, Vitest, Playwright.
2. Port design tokens and fonts from `prototype/index.html` into `src/styles/tokens.css` (see `DESIGN.md`).
3. App shell: phone layout, bottom tab bar (then Home, Quest, Ride out, Map, Adventure; five new tabs in M3), compact red SOS pill top right, level with each screen's first row once the rider is in the app (hold 2 s to open; not on the intro or Sign in, which ends with an "Emergency? Call 112" link instead), routing with back history, toast, bottom sheet.
4. i18next with EN + LV; language switch persisted.
5. PWA manifest, icons from `prototype/img/logo.png`, offline shell.
6. GitHub Actions: lint + test on PR; build + deploy to GitHub Pages on `main`.

Done when: the empty shell is live on GitHub Pages, installable on a phone, switching EN/LV.

### M1. Supabase and accounts (RK-021…027, RK-029, RK-032, RK-154)
**Done 4 Dec 2026** (git tag `m1`).

1. Create Supabase project; `supabase init`, link, first migration with `profiles` (+ PostGIS extension).
2. Auth: email + password, magic link, Google OAuth; password reset; sign out everywhere.
3. Onboarding intro (3 screens) on first launch.
4. Profile: name, photo (Storage), bike model, fuel range, location visibility setting. *(Bike model moves to the Garage and fuel range is dropped in M4.)*
5. Delete account (RK-027): from the Garage, confirmed by typing a word; the Edge Function `delete-account` removes the rider's Storage files, the auth user and, with it, the profile. Export of my data is a separate, later line (see Later below). *(Moves to Settings in M3.)*
6. Contract step for profile photos: once the app from task 4 is live (deployed from `main`), a migration drops `profiles.avatar_url`, unused since `avatar_path` replaced it. Update the pgTAP test that checks it still exists (`supabase/tests/avatars.test.sql`), the column lists in ARCHITECTURE.md §4 and §5, and regenerate `src/lib/database.types.ts`.
7. Nightly cleanup of abandoned sign-ups: a `pg_cron` job (built into Supabase, no extra cost) deletes accounts that were never confirmed and never signed in, 7 days after the latest sign-up (signing up again restarts the 7 days); their empty profile goes with them (they can't have uploaded files). Google accounts, confirmed accounts and anyone who has ever signed in are never touched; nor are invited, SSO or anonymous accounts, or any that own a Storage file. A second job keeps 30 days of pg_cron's run history. Migration with pgTAP tests; the privacy policy (M12) mentions it. Signing up again later simply starts a new account.
8. Finish an abandoned sign-up (RK-154): signing up again with an address whose account was never confirmed sends a new code and opens the code step, also within Supabase's one-minute wait between emails (the code step then counts down instead of showing an error). The password chosen this time is the one that works after confirming. A confirmed address still gets exactly the same answer as a new one, so the app never reveals that an account exists.

Done when: a new user can sign up with Google, edit profile with photo, sign out, reset password, delete the account, and finish a sign-up they abandoned.

### M2. Kin and ride-outs: database, and Russian (RK-155…RK-162, RK-106 Block, RK-017 Russian, RK-133, RK-146, RK-147)
**Done 6 Dec 2026.**

Planned 4 Dec 2026; closed after task 5 by the replan (5 Dec 2026), its app tasks moved (table above). "Kin" is the code name: the app calls them Friends from M3 (D12). Data model and rules: ARCHITECTURE.md §4–§6.

**Team feedback (5 Dec 2026).** Connecting with Kin must be as simple as on Facebook, Instagram or LinkedIn: our audience is younger riders, and invite codes feel too complicated. Kin becomes a **mutual request** (send a request, the other rider accepts), not a one-way follow, because Kin see Kin-only rides. Added: @handles, a "Who can find me" setting, search, rider profiles, a personal QR code, "Riders you've ridden with" suggestions, incoming and outgoing requests, limits against request spam, and **Block** (RK-106; Report comes in M8). Invite links stay for friends not on RoadKin yet and now start a normal request. Existing Kin links and open invites are kept. **No phone-contact import** (GDPR). Decisions O–W agreed 5 Dec 2026 (O with one change: typing a rider's full @handle finds `link` riders too). User-facing words such as the app's name and "Kin" live only in the i18n files, since both may be renamed.

**Russian (5 Dec 2026).** Russian becomes the third language (decision D1) in a task of its own before the Kin screens, so every new screen is built in English, Latvian and Russian from the start.

Decisions (4 Dec 2026), still in force for ride-outs:
- **A. Kin in M2, minimal**: invite links and codes only (task 1). *Replaced on 5 Dec 2026 by the team feedback above and decisions O–W.*
- **B, C.** RK-101 → Native, RK-134 → later (now Random ride, M11).
- **D. "Nearby" = any signed-in rider**, not only verified riders. When verification arrives (R2), decide whether joining non-friend rides needs it.
- **E. Joining**: Kin join a Kin ride instantly; on `nearby` and `everyone` rides a rider requests and the leader accepts or declines.
- **F. Exact meeting point**: only the leader and joined riders, whatever the visibility (Kin too: they get it with one tap).
- **G. Approximate area**: the meeting point snapped to a grid of about 2 km; distances to non-members in whole km, measured from the area.
- **H. Public link preview**: only `everyone` rides, only by link (never listed); a signed-out visitor sees the approximate card and the leader's **first name only** (no photo, no bike), and signs in to join.
- **I.** Riders who can see a ride-out see its leader's name, photo and bike even if the leader's profile is private; the form says so.
- **J. Joined riders before you join** (RK-147): those with public profiles by name, the rest as "+N riders". Members see all members. In the database (4 Dec 2026): riders who haven't joined get the joined count and only the rows of joined riders whose profiles they may see anyway (public, or their Kin); a private-profile member's row and id are never exposed to them. Since M2.4 (5 Dec 2026), "public" means a public profile whose owner is findable by everyone (decision O), and a member who blocked the reader is never shown.
- **K. Maps**: MapLibre GL JS with **OpenFreeMap** tiles (free, no account, no key) (settles D3). **Every map shows the OpenStreetMap attribution** ("© OpenStreetMap contributors", linking to the copyright page), as the ODbL requires, plus OpenFreeMap's credit.
- **L.** No "My location" meeting point preset; a pin within about 300 m of the phone's current position gets a "meet at a public place" hint (checked on the phone, not stored).
- **M. Old ride-outs**: out of the feed 30 min after departure (cancelled: at once); members see them until 12 h after departure; a nightly job deletes them 30 days after departure or cancellation.
- **N. Limits**: up to 3 upcoming ride-outs per leader; departure within 14 days (long rides: D18); 2–15 riders including the leader; note up to 280 characters.
- **Links that leave the app** (ride-out shares, Kin invites) must answer HTTP 200 on GitHub Pages, where deep links like `/roadkin/ride-out/<id>` come from `404.html` with status 404 and link previews may fail. They point at the app's root with a parameter: `/roadkin/?ride=<id>` and `/roadkin/#kin=<code>` (ARCHITECTURE.md §6, Links that leave the app).

Kin requests (decided 5 Dec 2026; details in ARCHITECTURE.md §4–§6):
- **O. "Who can find me"** (`findable_by`): `everyone` (partial @handle and name search, plus everything below), `link` (typing my full @handle, my personal link or QR, riders I'm on a ride with, "Riders you've ridden with") or `nobody` (no one can find me or send me a request; I can still send requests and invite links). **Default `link`** for existing and new riders (privacy by default, GDPR Art. 25). From M3 every rider is asked once (D13).
- **P. Silent decline**: the sender keeps seeing "Requested" until the request expires, 30 days after it was sent. One request to the same rider per 30 days, whether it was declined, withdrawn or expired, so nothing gives a decline away. A request to a rider who already asked you makes you Kin at once.
- **Q. Limits**: 20 requests sent per rolling 24 hours; 60 searches an hour; at most 5 open invites (as now). @handle changes at most once per 30 days.
- **R. Block** (asymmetric, silent): the blocked rider can't find the blocker, open their profile or link, request them or see their rides. The blocker can't request or join the blocked rider's rides and doesn't see them in the feed, but still sees the blocked rider in other leaders' member lists (to avoid them there); the blocked rider doesn't see the blocker there (they count toward "+N"). Blocking ends the Kin link, deletes the blocker's requests to the blocked rider and declines theirs (since M3.3a: declined, not deleted, so to them it still looks open, like any silent decline), removes the blocked rider from the blocker's upcoming rides (declined) and takes the blocker off the blocked rider's upcoming rides (left). Nobody is told. Unblocking doesn't bring Kin back. The signed-out public preview can't know who is looking (first name only, decision H). From R1 blocks also cover challenges, SOS help requests and Top lists; from R2 chat and groups.
- **S. Personal QR and link**: a QR request, not instant Kin, so a QR posted online can't make strangers Kin. The link holds an unguessable token, `/roadkin/#rider=<token>`, which the rider can reset.
- **T. Invite links** for friends not on RoadKin yet: opening one (after sign-in) turns it into an incoming request from the inviter, answered like any other. The typed code stays as a small "Got a code?" fallback, because an installed iPhone app opens links in Safari.
- **U. @handles**: 3–20 characters, `a–z`, `0–9`, `_` and `.`, starting with a letter, case-insensitive and unique; reserved names (`roadkin`, `admin`, `support`, `sos`…) refused. Existing and new riders get a generated one (`rider_k7qm4x`) and a "Pick your @handle" card until they change it.
- **V. Suggestions**: riders joined on the same ride as you (leader included) that departed in the last 30 days (rides are deleted after 30 days), not Kin, not blocked either way, `findable_by` not `nobody`.
- **W. No phone-contact import** (GDPR). No "Kin in common" yet (it reveals who knows whom).

Russian (decided 5 Dec 2026):
- **X. Emails in the rider's language.** The app saves the rider's language on the account, in Supabase user metadata (`language`), which the email templates read: at sign-up, after signing in, and when a signed-in rider switches language (every switch and every sign-in, also without a reload). A device where the rider never chose a language follows the account instead (a new phone), so signing in never overwrites it with the default. `profiles.language` stays unused for now; push (M6) reads the metadata or syncs it. Each auth email template picks Russian, Latvian or English from it; a missing or unknown value gets English. A password reset asked while signed out uses the language last saved on the account. A Send Email Hook (our own provider, a new API key) is reconsidered when D9 moves to our own domain.
- **Y. Russian in Oswald and Inter.** Big Shoulders Display and Instrument Sans have no Cyrillic, so in Russian the whole text (Latin letters and digits too) uses Oswald for headings and Inter for body text, never two fonts in one line. Their Latin files join the offline shell (about 77 KB).
- **Z. Wording.** Informal «ты». Ride-out «Выезд», rider «райдер», @handle «ник», quests «Квесты». "Kin" stayed in Latin letters with no case ending; with D12 it becomes «друзья» and that rule goes. Everything else waits for a native speaker in `docs/RU_REVIEW.md`.

Tasks:
1. **Kin links (minimal, RK-155).** `kin_links`, `kin_invites`; invite by link or code, see who sent it, accept, list, remove; accepted Kin read each other's profiles. **Done 4 Dec 2026** (live two-account test passed).
2. **Ride-out tables and read rules.** `ride_outs`, `ride_meeting_points`, `ride_members`, the visibility helper, RLS, the read functions (feed, detail, mine, members, public preview); pgTAP for every row of the visibility table and for decision J's member rows. **Done 4 Dec 2026.**
3. **Write rules.** Functions to post, edit, cancel, request, leave, accept or decline, and remove a rider; limits, with the 3-upcoming limit under a per-leader lock; capacity under concurrent joins; instant Kin joins, no re-request after a decline; a new time or meeting point clears every member's "Got it"; direct writes refused. pgTAP races over two real connections (dblink, tests only). **Done 4 Dec 2026.**
4. **Kin requests and Block: database** (RK-155…RK-162, RK-106). One migration (`*_kin_requests.sql`): @handles and `findable_by` on `profiles`; `kin_requests`, `rider_blocks`, the personal link token; search, requests, answers, withdraw, suggestions, block and unblock as functions; blocks honoured by the profiles, ride-out and member read rules; invites now open a request; the nightly job also clears old requests. pgTAP for every rule, and a dblink race for the daily limit. **Done 5 Dec 2026** (pushed to the hosted project).
5. **Russian as a third language** (RK-017, decisions D1, X–Z). `src/i18n/ru.json` with every key and Russian plural forms; the switch EN | LV | RU; every screen checked at 390×844 in all three languages; Russian text in Oswald and Inter, with a test that every character has an offline font; auth emails in the rider's language, redesigned as branded HTML emails whose subject starts with the code; `docs/RU_REVIEW.md`. **Done 6 Dec 2026**: merged to `main`; the three templates and subjects pasted on the dashboard (`supabase/templates/README.md`); a live test of each email in EN, LV and RU (9 of 9), each checked against the language saved on the account. The live test found that switching back to a language saved earlier, or signing in again after the account's language changed, saved nothing until the page was reloaded; fixed with two tests that replay it.

### M3. Five tabs, Settings and Friends (RK-163, RK-164, RK-155…RK-162; D12, D13, D14, D39)
1. **Five tabs.** Tab bar Home · Quest · **Ride** (raised orange centre) · Map · Apex (DESIGN.md §4). New paths `/ride`, `/apex`, `/friends`, `/settings`; old ones redirect (`/ride-out` and `/adventure` → `/ride`, `/garage/kin` → `/friends`, `/garage/profile` → `/settings/profile`, `/garage/delete-account` → `/settings/delete-account`). Home as in the sketch: Garage card (filled in M4), Friends (request badge), Progress and Awards (filled in M9), Settings; Groups and Chat appear only when they ship (R2), never as dead buttons. Quest, Ride, Map and Apex get their sketch layout with honest "coming" states. **Settings** as in the second sketch (§8), with only the sections that work so far: Account and profile (name, @handle, photo; login by email or Google; password; log out; delete account), Privacy (My profile, My quests and badges, Who can find me, Blocked users from task 3), Units and language (language only), About (version, licences). Later sections join when their milestone ships; no "Later" rows (D39). The Garage keeps only bikes (M4). The Adventure and Weather screens go (D14). Placeholder texts and code comments that name old milestones (the SOS sheet's "M5", intro slide 3) are updated. EN/LV/RU, screens e2e at 390×844. **Done 6 Dec 2026**: merged to `main` as version 0.3.0 (Settings › About shows the version and the commit). Passed the live phone test: tabs and "Soon" states; a Privacy choice saved and changed back; a reserved @handle refused and a free one picked (locked for 30 days); a new account signed up; a password changed by an emailed code and used to sign in; an old address redirected; a language switch saved on the account. Getting the phone onto the new version took two full restarts instead of one tap on the prompt (task 5).
2. **Friends wording** (D12): every "Kin" in the three language files becomes Friends / Draugi / Друзья; keys stay `kin.*`, database answers stay `kin.*` codes; the sign-in tagline keeps "kin" as wordplay on the app's name. `RU_REVIEW.md` updated. **Done 7 Dec 2026**: a unit test keeps "Kin" off every screen except the app's name and that tagline. Live check on the phone: Home and the Friends screen in Latvian (Draugi, DRAUGI) and Russian (Друзья, ДРУЗЬЯ); two Latvian wordings changed after it ("Jūs abi redzat…", "izbraucienus, kas paredzēti tikai draugiem").
3. **Friends: app** (was M2.6; RK-158…RK-162, RK-106 Block). Split in two on 7 Dec 2026; "Add friend" on ride member lists moved to M5 task 3, where the lists are built.
   - **3a. Requests, Find and Block.** Friends from Home in three sections: My friends, Requests (Accept / Decline, Withdraw; the count on Home's Friends row), Find (search by name or @handle, "Riders you've ridden with" only when there are any, "Got a code?", Invite a rider). Invite links and codes become the inviter's request (`open_kin_invite`; `accept_kin_invite` stays in the database until task 4). A rider screen (photo, name, @handle, motorcycle; one action by relationship; Block, confirmed in a sheet first) and Settings › Privacy › Blocked riders with Unblock. Live updates: a migration (`*_kin_live.sql`) sends an empty private broadcast to a rider's own topic, never a row, and only to riders a change may reach; a silent decline or a block is never told to the sender or the blocked rider (pgTAP `kin_live.test.sql` proves who is told). A block now declines the blocked rider's open request instead of deleting it, so it still looks open to them (decision R). **Done 7 Dec 2026**: merged to `main`, the migration applied to the hosted project. Passed the live test with two accounts (phone and browser): a request arrived without a reload; a decline and a block changed nothing on the sender's screen, before or after a reload, and the hosted project's signal log shows that only the rider who did it was told; Blocked riders and Unblock; friends at once after that, live on both screens. Note: 3a's commits name RK-159 by mistake; My QR (RK-159) is 3b.
   - **3b. My QR** (RK-159): show, share and reset my QR and link; scan another rider's with the camera in the app. Two buttons above the Friends tabs, My QR and Scan (a fourth tab doesn't fit a small phone in Latvian or Russian). A scan or an opened link (`#rider=<token>`) opens the rider's screen, where Add friend sends a request; a link opened signed out waits until sign-in. No migration: the database has had the links since M2.4. One library, `qr`, draws and reads codes (two were approved on 7 Dec 2026); the reading part is downloaded only once the camera is open. **Built 7 Dec 2026**; the live test with two accounts comes next.
4. **Ask once** (RK-164, D13). After the first sign-in, and once for every existing rider: "Pick your @handle", then "Can riders find you by name?" with two equal buttons and nothing pre-selected; closing it keeps `link`. `profiles.find_me_asked_at` makes it once per account, not per device. Then the live two-phone test; a later migration drops `accept_kin_invite` (contract step).
5. **App updates in one tap** (small; found in task 1's live test; best done before task 4's two-phone test). The prompt "A new version of RoadKin is ready" works, but the installed app only looks for a new version when it really starts. Brought back from the background, as riders usually open it, it keeps the old version and never asks. After a real start the prompt waits until the new version has downloaded (about 1.3 MB). And for up to 10 minutes after a deploy, GitHub Pages' cache can still hand out the old `sw.js` (`Cache-Control: max-age=600`). The way round it was to close the app twice: the first start downloads the new version, the second runs it. Fix:
   - look for a new version whenever the app comes to the front (`visibilitychange`) and every hour while it is open (`registration.update()`, vite-plugin-pwa's periodic check), so the prompt appears within seconds and one tap on Reload updates. It still never reloads by itself (an SOS may be open);
   - since task 1 every build carries its commit (`__APP_BUILD__`), so a docs-only push to `main` also ships a "new version". Stamp the last commit that changed the app instead (or skip the deploy when only docs changed), so riders are asked only when something changed;
   - unit tests with a fake registration (a check on coming to the front, and hourly); live test: deploy, wait until GitHub Pages serves the new `sw.js`, bring the app to the front, one tap.

   **Done 7 Dec 2026** (version 0.3.1). The app asks for a new version when it comes to the front, when it comes back online and every hour while open, at most once a minute and never offline (`src/pwa/watchForUpdates.ts`). The build carries the last commit that changed the app (`scripts/buildStamp.ts`), so a docs-, test- or database-only push ships the same `sw.js` and nobody is asked. Live test: the phone took 0.3.0 · 189348a the old way one last time; then 0.3.1 was deployed, and once GitHub Pages served its `sw.js`, the app brought back from the background showed the prompt and one tap on Reload gave 0.3.1 · 08555d8.

Done when: the five tabs are live; two phones become friends by name search (both said yes), by @handle and by QR; a rider who said no can't be found by name; a new version reaches a phone with one tap.

### M4. Garage and bikes (RK-165…RK-171, RK-209, RK-024 changed, RK-026 removed; D15, D16, D17, D38)
1. **Bikes: database.** `bikes` (manufacturer, model, type, cc), `bike_service` (owner only: last service date and km, interval in km and months), `odometer_readings`, Storage bucket `bike-photos` (`<rider id>/<bike id>/…`, so account deletion finds them). Privacy › My bikes (RK-209, `profiles.bikes_visibility`): only me (default), friends, or everyone who can see my profile (D38); a ride-out still shows the bike for that ride to whoever sees the ride, and the form says so. Read functions show a bike label instead of `profiles.bike_model` (`private.bike_label`: the bike picked for that ride, else D17's rule). Each profile's `bike_model` text becomes its first bike (the text as model; manufacturer and type empty until the rider completes them, D15). pgTAP, including visibility, blocks and account deletion.
2. **Bike-type icon set** (D16): one 24 px, 1.8-stroke icon per bike type in `icons.svg`, shown on StyleCheck; the team reviews them before task 3 ships.
3. **Garage: app.** Garage list from Home; add and edit a bike (manufacturer, model, type picker with icons, cc, odometer, last service date and km, service interval), up to 6 photos per bike through the avatar pipeline (re-encoded, no EXIF or GPS), delete; Home Garage card as in the sketch (photo, bike, status, next service by date or km); the Ride button shows the bike type (D17); "Complete your bike" for migrated bikes. Delete account's list of what goes names the bikes and their photos instead of the motorcycle and fuel range (still listed in M3's live test).
4. **Contract step.** With the app from task 3 on `main` (it no longer reads or writes them), a migration drops `profiles.bike_model` and `profiles.fuel_range_km` (RK-026). `my_profile()` returns the row type, so it follows; update the column grants, pgTAP, ARCHITECTURE.md §4–§5 and `database.types.ts`, as M1 task 6 did for `avatar_url`.

Done when: a rider adds two bikes with photos and sees the next service on Home; the Ride button shows the latest bike's type; friends see the bike on cards; the old columns are gone.

### M5. Ride-outs on the Ride tab (RK-133, RK-135, RK-146, RK-147, RK-100, RK-102, RK-170, RK-173; D18)
1. **Map point picker** (was M2 task 7). MapLibre + OpenFreeMap, loaded only when opened; tap or drag a pin; attribution; the "near you now" hint. Map, quests and admin reuse it.
2. **Ride hub and posting** (was task 8). The Ride tab as in the sketch: Plan a ride (Short · Long · Random, Random from M11), Record (M7), Progress and challenges (M7, M10), your upcoming ride-outs, Ride-outs near you. Posting: the prototype's form with preview; who-sees-it notice; "Ride again" (RK-135). Migration: `ride_outs.kind` (`short`, `long`), `returns_at` (long rides, D18), `leader_bike_id`, `ride_members.bike_id`. Bike for today (RK-170) when posting or joining, skipped with one bike.
3. **Feed, ride page, joining** (was task 9): Ride-outs near you (friends' rides first, then within 50 km, by departure); "≈ N km away"; pick an area on the map if location is denied; join / request / leave / full; "Add friend" on the rider list.
4. **Leader and member views** (was task 10): accept or decline; meeting name and point plus a Directions link; "Plan changed" until "Got it"; who has confirmed; "Move meeting point" until 12 h after departure.
5. **Realtime** (was task 11): requests, joins, leaves, cancellations and meeting point changes arrive live with in-app toasts (push: M6). Then the live two-phone test.
6. **Share card** (was task 12): story and post formats, EN/LV/RU caption, the system share sheet; "Hide exact meeting point" on by default; only `everyone` rides carry a link (`/roadkin/?ride=<id>`).
7. **Cleanup and docs** (was task 13): nightly deletion job with pgTAP; ARCHITECTURE.md as built; note for the privacy policy (M12).

Done when: two phones post, find and join each other's ride (short and long), each with their bike for today, and see the member list update live.

### M6. SOS and notifications (RK-003, RK-087, RK-088, RK-089, RK-104, RK-122, RK-123, RK-200…RK-203, RK-206, RK-210…RK-212; D9, D19, D20, D21, D35)
Safety comes before the game: SOS is promised on every screen.
1. **Own domain and email provider** (D9): Brevo or Resend on the free tier, auth emails moved over, Supabase's hourly email limit raised. SOS emails need it.
2. **Emergency contacts** (RK-089; the sketch's name for trusted contacts): up to 5 (name, phone, email, language); owner only; Settings › SOS and emergency, with "Tell them you added them". The form asks for an email as well as the phone, because in R1 only email reaches a contact automatically (D21).
3. **Web push and the inbox** (RK-206, RK-122, RK-123, RK-212): our own VAPID key pair (function secret), `push_subscriptions`, Edge Function `notify`; permission asked when it first matters. Settings › Notifications grouped as in the sketch (Safety, Social, Quest and progress, Garage and Apex, While riding). **While riding: only safety alerts**, on by default: "riding" means a recording is in progress (the only time a web app knows); everything else waits in the inbox behind the Home bell. First uses: friend requests, ride-out requests and plan changes.
4. **SOS with categories** (RK-200, RK-088, RK-210, RK-211): the sketch's sheet: 1 Where (position, accuracy, Plus Code, Copy), 2 What happened (Accident · Breakdown · Out of fuel · Other), 3 Request help. Accident, or Other with "Someone is hurt", shows **Call 112** first and large; breakdown and out of fuel use help wording, never "emergency". Call 112 is visible in every state. **Who receives my SOS** (Settings › SOS and emergency: emergency contacts, friends, riders nearby; all on by default, D19); the sheet shows who will get it before sending. **Medical info** (blood type, notes) is kept on this phone only and shown in the sheet under "For whoever helps you", next to a guide to the phone's own Medical ID (D35). `sos_events`, `sos_recipients` (who was alerted and how they answered).
5. **Dispatch** (RK-087, RK-201, RK-203, RK-104): Edge Function `sos-dispatch` per D19: friends (push and in-app), emergency contacts (email; "Text my contacts" opens the phone's own SMS app with the message and a map link, D21), helpers nearby (D20). Responders appear live ("I'm coming", ETA); "I'm OK" ends it for everyone. Intro slide 3 switches to "Never ride alone" (`intro.ridePrepared`).
6. **Helping** (RK-202): Settings › Notifications › Safety › "SOS from riders nearby" (off by default, offered once after the first recorded ride, D20); while it is on and the app is open, a 1 km area is kept for 2 hours; the help screen (name, photo, bike, distance; exact point after "I can help"); Block and Report from it.

Done when: on two phones a breakdown request reaches a friend and an opted-in helper as a help request; an accident shows Call 112 first; emergency contacts get an email; switching a group off in "Who receives my SOS" leaves it out; the medical info shows in the sheet and exists nowhere on the server; "I'm OK" ends it for everyone.

### M7. Record, ride privacy and service reminders (RK-109, RK-110, RK-172, RK-174, RK-168, RK-169, RK-207, RK-208, RK-213; D22, D23, D38)
1. **Spike, done early** (any time before M7; it settles D22): a test page records GPS with a screen wake lock on an installed iPhone app and an Android phone on 30–60 min rides: gaps, battery, heat, what happens when the screen locks or a call comes in.
2. **Rides: database.** `rides`; `finish_ride(ride, track)` computes the distance with PostGIS from the uploaded track (drops jumps, flags what is implausible), keeps the track 30 days for the owner only (D23), then only totals. pgTAP.
3. **Record: app** (RK-172, RK-213): the big Record button; bike for today; distance and time (no speed shown, no top speed stored); pause, finish, discard; saved on the phone if the network drops and uploaded later; ride history and ride page (RK-109, RK-110); Progress and challenges card: km this month and this season (RK-174). Settings › Ride and recording as in the sketch: auto-pause when stopped (on), stop recording (manually, or after 30 minutes without moving), keep screen on (on; turning it off warns that recording stops when the screen locks), battery saving (a black screen with only distance and time).
4. **Service reminders** (RK-168, RK-169): estimated km per bike = latest odometer reading + km recorded on it since; "service soon" within 500 km or 30 days; Garage card and Garage show it; an odometer check after 30 days or 1 000 km since the last reading, and in bike for today; a push once a service is due.
5. **Ride privacy** (RK-207, RK-208): Settings › Privacy › My rides (only me, the default, or friends; D38). Friends see date, km, bike and the route while it is kept. **Hide ride start and end near home** (on by default): everyone but the rider sees each route without its first and last 500 m, so no home address is ever asked for or stored. pgTAP: a friend gets the shortened track, a stranger nothing.

Done when: a recorded ride on a real phone adds its km to the bike, the Garage card says "Service in about N km", and confirming the odometer corrects the estimate; a friend sees the ride without its first and last 500 m.

### M8. Admin and quest content (RK-187, RK-189, RK-190, RK-175, RK-178, RK-179, RK-106 Report, RK-108; D24, D25)
1. **Admin foundations** (RK-190): `private.staff` (admin, moderator), granted only by SQL on the dashboard, never in a migration (the repo is public); `private.is_admin()` also requires MFA (TOTP, `aal2`); `admin_audit_log` written by triggers; the `/admin` area as a separate, lazy-loaded part of the app (its route guard is a convenience; RLS decides). `profiles.role` is dropped once nothing reads it.
2. **Partners** (RK-189): `partners`, `partner_locations`; logos in a public bucket; admin list and form (category, name, EN/LV/RU description, contacts, languages, locations on the map, opening hours, published).
3. **Quests: database** (RK-175, RK-178, RK-179): `quest_themes`, `quests` (thematic or partner, route line, points, difficulty, beginner-friendly, cover, EN/LV/RU texts, draft / published / archived), `quest_checkpoints` (order, point, radius up to 200 m, photo rule, hint). Riders read published ones; admins everything. pgTAP: a rider's direct writes are refused.
4. **Quests: admin editor** (RK-187): route from a GPX file (from any route planner) or clicked on the map; checkpoints on the map; photo rule per checkpoint; points; preview; publish; the audit log per quest.
5. **Quest tab**: Take quest (Thematic · Partners), list with distance from you, detail (route and checkpoints on the map, distance to each, photo rules, points, beginner tag), Start quest. Create own quest shows "coming" (R2, D34).
6. **Report and moderation** (RK-106 Report, RK-108): report a rider from their profile, a ride-out or a help request (reason chips, optional note); moderators and admins review in the admin area.

Done when: an admin with MFA publishes a 3-checkpoint quest from a GPX; riders see it on the Quest tab; the same write without MFA or by a rider is refused (pgTAP); the audit log shows who changed what.

### M9. Quest play and points (RK-140, RK-142, RK-145, RK-176, RK-177, RK-180, RK-181, RK-191; D26, D27, D28, D29)
1. **Check-in: database**: `quest_runs`, `checkins`, private bucket `checkin-photos`; `start_checkin` checks 200 m and accuracy ≤ 50 m on the server, and plausibility (§9 of ARCHITECTURE.md); it stores the distance and accuracy, not the position; then a 10-minute slot for the photo; `finish_checkin` needs the photo. Limits on tries. pgTAP: outside 200 m, poor accuracy, no photo, late photo, someone else's run, a second check-in.
2. **Check-in: app** (RK-176, RK-145, RK-140): the in-app camera (live viewfinder; no gallery, no file picker) with the photo rule on screen; the photo re-encoded on the phone (no EXIF or GPS); the GPS fix and its accuracy; plain messages ("You're 340 m away"); carry on another day.
3. **Points** (RK-180, RK-181): `points_ledger`, append-only; a completed quest writes its points once per rider; daily cap; `my_points()`; Progress and Awards (balance, history); the points rules page (D27).
4. **Completion card** (RK-177, RK-142): made on the phone from the rider's check-in photos (story 1080×1920, post 1080×1350): quest name, date, checkpoints, points; no coordinates; Share (system sheet with the image) and Download.
5. **Photo checks and review** (RK-191): an Edge Function hashes each check-in photo; near-duplicates of the rider's earlier photos or of others' photos at that checkpoint, implausible travel and repeated failed tries flag the check-in; a flagged quest's points wait for review; the admin queue approves or rejects (a reversal row, with the reason shown to the rider).

Done when: on a real ride a rider completes a 3-checkpoint quest with photos, gets the points once, and shares the card; a check-in 300 m away, without a photo, or with a reused photo can't earn points.

### M10. Badges and challenges (RK-151, RK-152, RK-153, RK-146, RK-182, RK-186, RK-188, RK-150)
1. **Badges** (RK-182, RK-188): admin-managed catalogue (distance, quests, themes, community, garage), `rider_badges`, awarded after rides and quests (once each), badge points into the ledger; the Awards grid and a "New badge" moment. Never for speed, km in one day or daily streaks.
2. **Friend challenges** (RK-151, RK-152, RK-153): challenge friends to a quest with a deadline (1–30 days); accept or decline; progress list (checkpoints done, no ranking by time); the same bonus for everyone who finishes in time (capped a week); push invites; Quest › Challenges. "Ride it together" posts a ride-out for the quest (RK-146).
3. **Official challenges** (RK-186): the admin sets a goal (quests in a theme, number of quests or checkpoints, recorded km over at least 7 days), a period and points; riders join and see progress on Quest and Ride.

Done when: two riders accept a friend challenge, both finish on different days and both get the bonus; the 1 000 km badge appears after recorded rides.

### M11. Apex and Map (RK-192…RK-194, RK-196, RK-197, RK-215, RK-005, RK-071, RK-134; D30, D31, D32)
1. **Apex** (RK-192…RK-194): Find (Moto schools, Instructors, Shops, Rent, Bike service) and a partner page (call, website, Directions, opening hours, its quests); Top: Quests (most completed in 30 days) and Friends (quests completed this month, only friends who let you see their progress); Top bikers and routes "coming" (R2). Readable signed out (D32).
2. **Map tab**: full-screen map, my position, layers (rider reports, partners, quest checkpoints) and filters; from the breakdown help request, "Nearest bike service" (RK-005).
3. **Rider reports** (RK-196, RK-197, RK-071): + Accident, + Observation (gravel, roadworks, oil, animals, pothole, water, obstacle, broken-down vehicle, poor visibility); no free text or photos in R1; expiry per type; Still there / Gone; the reporter is never shown; limits; an accident report says "Someone hurt? Call 112". No radar (D30). While recording, the app alerts the rider to a fresh accident or hazard report within 5 km (RK-215; Settings › Notifications › Safety › "Accidents and road reports"): checked in the app, never by push, so nobody's position is tracked.
4. **Random ride** (RK-134): pick a distance band and get a partner place or quest checkpoint you haven't visited; Directions, Record, or post it as a ride-out.

Done when: a rider finds a moto school and calls it, reports gravel that a second phone sees and marks gone, and gets a random destination 40–80 km away.

### M12. Beta
1. **Content**: 15–20 quests in Latvia (at least 3 themes, 2 partner quests), partners in every Apex category with their consent, the badge catalogue, one official challenge for May 2027.
2. **Privacy policy and terms.** The policy says what stays after an account is deleted: Supabase's own logs and backups, until they expire (ARCHITECTURE.md §6). An email sign-up never confirmed and never signed in is deleted, with its empty profile, 7 days after the latest sign-up; signing up again later starts a new account. Ride-outs: the rider's location is never stored, only the meeting point the leader picks; non-members see a 2 km area; ride-outs are deleted 30 days after departure or cancellation; invites expire after 7 days. Friends: who can find a rider ("Who can find me", asked once, default: full @handle, link or QR only); requests kept 30 days; blocks kept until unblocked or the account is deleted; no phone contacts are read. New: bikes and their photos; recorded tracks (30 days, then totals; friends see them only if the rider chooses, without the first and last 500 m); check-in photos (who sees them, kept until deleted); points (terms, D27); helper areas (2 hours); SOS events (30 days); emergency contacts' details (given by the rider, used only for SOS); medical info (stays on the rider's phone, never reaches RoadKin); the notifications inbox (30 days); support requests; the admin audit log; reports.
3. **Minimum age**: 16+ proposed (Latvia's age of digital consent is 13), in the terms and at sign-up.
4. **Help and support** as in the second sketch (RK-131, RK-132, RK-214): FAQ (short articles in EN/LV/RU), Contact support and Report a problem (a form that lands in the admin area; replies by email; errors in the base map link to OpenStreetMap's own reporting), and the box "Emergency? Don't use these forms. Press SOS or call 112." The AI assistant waits (D36). About: Terms of use and Privacy policy pages. Accessibility pass, error and empty states.
5. Supabase Pro (D8) and a storage check (photos).
6. Invite 20–50 testers; feedback in GitHub Issues.

### Later (not scheduled)
- Export my data (RK-028, Could): a JSON download of everything RoadKin holds about the rider. It can reuse the "every file of a rider" list from account deletion.

## 5. Later releases (outline)
- **R2 Community**: chat between friends and for joined ride-out riders, groups with group ride-outs and chat (D33, with report and moderation tools; their notification switches join Settings); own quests (D34); Top bikers (opt-in) and Top routes from recorded rides; comments and ratings on road sections (RK-015); phone verification, phone login and a verified badge (RK-013, RK-014, RK-217, D4, D37); weather and official road conditions on the map (RK-199, D6, D14); maintenance log (RK-115); a places layer for fuel, food and stays (RK-076).
- **R3 Rewards and partners**: spending points on app options and partner rewards (RK-183…RK-185) with the stronger checks of §6; Premium pass and payments (RK-018, RK-117…RK-120); partner self-service, discounts and statistics (RK-019, RK-020, RK-078, RK-124, RK-125, RK-127, RK-129). Legal review of the points terms first.
- **R4 Touring**: the long-ride planner behind Ride › Long (multi-day routes, stops, per-day distance), country rules, weather per day, trip preparation, trusted-person check-ins, offline-friendly trip cards. Needs a routing provider (cost decision).
- **Native**: background GPS for Record and live location (with Privacy › My location, RK-032), crash detection, offline maps (Settings › Map › Download area, RK-007), voice navigation and alerts in an intercom or headset (RK-053), reliable push, mock-location detection and device attestation.
- **Later**: the AI assistant in Help (RK-216, D36), smartwatch and GPS unit (RK-218, RK-219), light mode (RK-031), miles (RK-030).

## 6. Points: terms, anti-cheat and phasing
**What earns points** (proposal, D26): a completed quest (points set per quest by the admin, 50–500, default 100); finishing a friend challenge in time (+50 for each rider who does, at most 3 a week); an official challenge (set by the admin); some badges (25–250). Nothing for km as such, speed, time, streaks or invites. At most 1 000 points a day.

**Terms** (proposal, D27; final text in M12, legal review before R3):
1. Points have no cash value. They can't be bought, sold, given to another rider or exchanged for money.
2. Points are earned only as the points rules say. RoadKin may correct mistakes and remove points gained against the rules (fake locations, reused photos, several accounts), and tells the rider why; the rider can ask for a review.
3. Points expire at the end of the calendar year after the one in which they were earned (points from 2027 expire on 31 Dec 2028). Spending uses the oldest first. No points expire sooner than 12 months after spending opens.
4. Points end with the account; they can't be moved to another one.
5. What earns points and what rewards cost may change, with 30 days' notice in the app. Points already earned aren't taken away by a change.
6. If the programme ends, riders get at least 3 months' notice to use their points.
7. Partner rewards are given by the partner under its own terms, while stock lasts. Rewards above a set value are checked by RoadKin before they're issued and need a verified phone number.

**Anti-cheat** (details: ARCHITECTURE.md §9):
- R1, while points can't be spent: GPS checked on the server (200 m, accuracy ≤ 50 m); photos only from the in-app camera, within 10 minutes of the GPS check; duplicate-photo detection; travel plausibility between check-ins and in recorded tracks; limits on tries; points once per quest; daily cap; capped challenge bonuses; flagged quests wait for an admin; every admin decision in the audit log.
- R3, before spending opens: a verified phone number and an account at least 30 days old to redeem; points spendable 7 days after they're earned; admin review for rewards of 2 000 points or more and for any physical item; one redemption per reward per rider; partner-side codes that work once.
- Native: mock-location detection (Android) and device attestation (Play Integrity, App Attest).
- A browser can't detect a faked GPS position. The checks above make cheating slow and visible, not impossible, which is why spending waits.

**Phasing**: R1 earn, see the balance and history, read the rules. R3 spend.

## 7. Map reports and speed cameras
The sketch has a Radars tab and "+ Radar" reports. Proposal (D30): **don't build them.**
- **Germany**: § 23 (1c) StVO forbids the person driving to use an app's speed-camera warning function (€75 and 1 point); the OLG Karlsruhe (7 Feb 2023, 2 ORbs 35 Ss 9/23) applied it to warnings from a passenger's phone too. On a motorcycle the user is the rider.
- **France**: devices and apps may not show where speed checks are (décret 2012-3, art. R413-15 Code de la route: €1 500, 6 points, device seized); only broad "danger zones" are allowed. Since November 2021 (décret 2021-468) a prefect can order apps to hide certain police checks (alcohol and drug checks up to 2 hours, others up to 12).
- **Switzerland**: Art. 98a SVG bans warning devices and public warnings of traffic checks (a Facebook-group warner was fined CHF 1 000); camera-warning apps are illegal.
- **Baltics**: no clear ban on such information found (Latvia's State Police publishes its fixed-camera map), but no legal check either.
- **RK-150**: a radar layer exists to let riders go faster without a fine. That rewards speed, indirectly.

Rider reports are therefore **Accident** and **Observation** (road hazards), with no police or radar category. Revisit only with legal advice per country. The second sketch's Map › Radar warnings and the "radars" notification are dropped for the same reason.

## 8. Settings (second sketch)
Settings opens from Home. The sketch's sections and rows, by release. A row that doesn't work yet is hidden, not shown as "Later" (D39), as with Groups and Chat on Home.

| Section | Row | Release | Notes |
|---|---|---|---|
| Account and profile | Name, photo | R1 (built; moves here in M3) | Plus the @handle (built) |
| | Login: email or phone | R1: email or Google | Phone login in R2 (RK-217, D37): it needs paid SMS codes |
| | Password: Change | R1 (M3) | By an emailed code, like Forgot password; a Google-only rider can set one |
| | Log out, Delete account | R1 (built) | This device or all devices; delete as built |
| Privacy | My location | Native (RK-032) | Hidden until live location exists: nothing in R1 shows a rider's position to others, and SOS always sends it to the people it alerts |
| | My rides | R1 (M7, RK-208) | Only me (default) or friends (D38) |
| | My bikes | R1 (M4, RK-209) | Only me (default), friends, or everyone who can see my profile (D38) |
| | Hide ride start and end near home | R1 (M7, RK-207) | On by default; 500 m off both ends of every route others see; no home address stored |
| | Blocked users | R1 (M3; database built) | |
| | Not in the sketch: My profile, My quests and badges, Who can find me | R1 (M3; built settings) | Existing settings that need a home; Privacy fits |
| SOS and emergency | Emergency contacts | R1 (M6, RK-089) | Up to 5; phone and email (D21) |
| | Medical information: blood type, notes | R1 (M6, RK-211) | On this phone only (D35, below) |
| | Who receives my SOS: emergency contacts, friends, riders nearby | R1 (M6, RK-210) | All on by default; per-category rules in D19 |
| Ride and recording | Auto-pause when stopped; Stop recording; Keep screen on; Battery saving | R1 (M7, RK-213) | Keep screen on is what lets the web app record (D22) |
| Notifications | Safety: SOS from riders nearby | R1 (M6, RK-202) | The helper opt-in; off by default (D20) |
| | Safety: Accidents, road, radars | R1 (M11, RK-215) as "Accidents and road reports" | No radars (D30); alerts in the app while recording, no push |
| | Social: Chat messages | R2 | With chat |
| | Social: Friend and group invites | R1 for friend requests; groups R2 | |
| | Quest and progress: New quests; Challenges and awards | R1 (M8–M10) | New quests off by default |
| | Garage and Apex: Maintenance reminders | R1 (M7) | |
| | Garage and Apex: Top lists and offers | R3 | Offers are marketing: off unless the rider turns them on |
| | While riding: Only safety alerts | R1 (M6, RK-123) | On by default; riding = a recording in progress; the rest waits in the inbox (RK-212) |
| Units and language | Distance and speed | Later (RK-030) | km only in R1; the row will say "Distance": no speed anywhere (RK-150) |
| | App language | R1 (built) | |
| Map | Offline maps: Download area | Native (RK-007) | |
| | Radar warnings, Warning sound | Won't (D30) | Removed |
| Connected devices | Intercom or headset | Native (RK-053) | |
| | Smartwatch, GPS unit | Later (RK-218, RK-219) | A GPS unit through GPX files first |
| Appearance | Dark, Light, Automatic | Later (RK-031) | Dark only in R1 |
| Help and support | Ask a question (AI assistant) | Later (RK-216, D36) | A new paid service |
| | FAQ, Contact support, Report a problem | R1 (M12; RK-131, RK-132, RK-214) | With the emergency note |
| About | App version, Terms of use, Privacy policy | R1 (version and licences in M3; terms and policy in M12) | Plus map data and font licences |

The Home bell from the same sketch opens the notifications inbox: R1 (M6, RK-212).

**Medical information (D35).** Blood type and medical notes are health data, a special category under GDPR Art. 9. Proposal: keep them **only on the rider's phone** (the app's own storage, never sent to Supabase), show them in the SOS sheet under "For whoever helps you", and guide the rider to also fill in the phone's own Medical ID (iPhone) or Emergency information (Android).
- For: RoadKin never receives health data, so there is nothing of it to leak, back up, export or delete, and no special-category processing on our side to justify and document (to be confirmed in the M12 legal review). It works offline.
- Against: it is lost with the phone or when the browser's storage is cleared, and doesn't move to a new phone. It is cleared on sign-out on that phone, which protects a shared phone but means typing it again. Above all, a web app can't show anything on a **locked** phone: a helper sees it only if the SOS sheet is open on an unlocked phone. The phone's own Medical ID shows on the lock screen and paramedics know to look for it, which is why the guide matters more than our copy.
- The alternative, storing it on the server (encrypted) and sending it to helpers on SOS, would survive a new phone but needs explicit consent, probably a DPIA, and would hand health data to strangers. That is too much for what a blood-type note adds; medics test before acting anyway.

**Emergency contacts, phone numbers and SMS (D21, D37).** Emergency contacts are third-party personal data: stored owner-only, used only for SOS, and the app asks the rider to tell them.
- With D21 (no paid SMS in R1), a contact is reached automatically **only by email**. A phone number is used when the rider taps "Text my contacts", which opens their own SMS app with the message ready. A contact with only a phone number therefore hears nothing if the rider can't tap. The form asks for an email too and says plainly what reaches each contact. If the team finds that gap too big for the beta, the option is SMS for urgent SOS only (D21).
- Phone login doesn't fit D21: it needs an SMS provider for every login code, and phone-code endpoints attract SMS-pumping fraud (bots requesting codes to premium numbers), which needs CAPTCHA and tight limits. It moves to R2 with phone verification (D4, D37); R1 logs in by email or Google.

## 9. What changes for work already built
Reused as built: sign-in and accounts, the profile (name, photo, @handle, Who can find me, visibility settings), account deletion (new buckets follow its `<rider id>/` folder rule), abandoned sign-up cleanup, the Kin database (requests, blocks, links, invites, search, suggestions) as Friends, the ride-out database (tables, reads, writes, limits, races), i18n with Russian, branded emails, PWA, CI, the shell (SOS pill, sheet, toast, tab bar).

Reworked:
- Tab bar and paths (M3): Ride in the centre, Apex instead of Adventure; Garage split into Garage (bikes) and Settings; the Kin screen folds into Friends.
- UI words: Kin → Friends (D12); placeholders that name old milestones.
- SOS sheet (M6): categories, the Call 112 rules, who receives it, medical info; "trusted contacts" are called emergency contacts.
- Settings (M3 onwards): the second sketch's sections replace the Garage's account card and language row.
- `ride_outs` and `ride_members` (M5): `kind`, `returns_at`, the bike for the ride; additive columns, the read functions show the ride's bike.
- Rider cards, ride-out cards, friend lists and invites (M4): the bike comes from `bikes`, not `profiles.bike_model`.

Removed:
- `profiles.fuel_range_km` and RK-026 (expand/contract, M4); `profiles.bike_model` once bikes replace it (M4); `profiles.role`, replaced by `private.staff` (M8).
- From the old draft data model: XP and levels (`xp_events`, the tachometer gauge, D29), challenge stakes, the `places` table (partners take its place in R1; a places layer comes in R2).
- Adventure tab and Weather screen (M3; weather returns in R2).
- Radar warnings (RK-198, Won't), including the second sketch's radar settings.
- The location setting moves out of R1 (RK-032 → Native): the stored `location_visibility` stays for live location.

## 10. Open decisions
Decided earlier:

| # | Question | Default if not decided |
|---|---|---|
| D1 | Languages | **Decided 5 Dec 2026: EN, LV and RU**; LT and ET later, when copy is ready |
| D2 | Public or private GitHub repo | Public (free GitHub Pages) |
| D3 | Map tiles provider | **Decided 4 Dec 2026: OpenFreeMap** with MapLibre GL JS; OpenStreetMap attribution on every map |
| D4 | SMS provider for phone verification and paid SMS | R2. R1 sends no paid SMS (D21) |
| D5 | what3words licence | Plus Code + coordinates in R1; what3words if budget allows |
| D6 | Weather data source | Open-Meteo for R2; check LVĢMC terms |
| D7 | App name: RoadKin vs RideKin | RoadKin |
| D8 | When to move Supabase to Pro ($25/mo, no pausing, 100 GB storage) | Before beta (M12), earlier if photos fill the free 1 GB |
| D9 | Email provider (custom SMTP) and a sending domain | **Interim: Gmail SMTP** from a project Gmail account. Own domain (about €10–20/year) plus Brevo or Resend on their free tier **in M6** (SOS emails need it). When switching, raise Supabase's hourly email limit (ARCHITECTURE.md §6, known limitation) |

New (5 Dec 2026). **All approved on 5 Dec 2026 as recommended.** For D21 the gap is accepted for the beta: an emergency contact with only a phone number hears from RoadKin only when the rider taps "Text my contacts"; no paid SMS in R1.

| # | Needed by | Question | Decision |
|---|---|---|---|
| D10 | now | Order after R1 | R2 Community, R3 Rewards and partners, R4 Touring (§3) |
| D11 | now | First-release scope | As in §4 and §8. If time runs short, move to R2 in this order: Random ride, road report alerts while riding, battery saving, official challenges, Top › Friends, partner quests |
| D12 | M3 | Kin → Friends in the app? | Yes: Friends / Draugi / Друзья in every screen; RoadKin and the sign-in tagline "Find your kin." stay; code and database keep `kin` |
| D13 | M3 | Default for name search | Keep `link` as the default (GDPR Art. 25); ask once, after the first sign-in, with two equal buttons and nothing pre-selected; changeable in Settings |
| D14 | M3 | Weather (not in the sketch) | Remove the Weather screen now; riding weather returns in R2 as a Map layer and a Home card |
| D15 | M4 | `profiles.bike_model` | Move it into each rider's first bike, then drop the column (expand/contract) |
| D16 | M4 | Bike types and icons | 10 types: cruiser/chopper, sport/superbike, naked, adventure, touring, enduro/dual-sport, off-road, scooter, classic/café racer, other; drawn in-house as SVG in the prototype's icon style, reviewed by the team |
| D17 | M4 | Ride button icon with several bikes | The team's rule (latest added), but once a bike for today has been picked, show that one |
| D18 | M5 | Long ride limits | Departure up to 60 days ahead (short: 14); return date optional, up to 14 days after departure; both count toward the 3 upcoming rides |
| D19 | M6 | Who SOS alerts, per category | "Who receives my SOS" in Settings (emergency contacts, friends, riders nearby), all on by default; the sheet shows who will get it before sending. Accident or someone hurt: Call 112 first, then every group switched on. Breakdown, out of fuel, other: friends and riders nearby switched on; emergency contacts only if the rider ticks it for that request |
| D20 | M6 | Helpers nearby in R1 (no phone verification yet) | "SOS from riders nearby" (Notifications › Safety) off by default, though the sketch shows it on, because it keeps the rider's area for 2 hours; offered once after the first recorded ride. Senders need an account at least 7 days old with a photo; helpers see a 1 km area until they tap "I can help"; Block and Report on the help screen; verification in R2 |
| D21 | M6 | SOS channels without paid SMS | Keep it for the beta: push and in-app for riders; email to emergency contacts (the form asks for one); "Text my contacts" from the rider's own phone. A phone-only contact hears nothing if the rider can't tap (§8). If that is too big a gap: SMS for urgent SOS only, through the D9 provider (Brevo also sends SMS) with a monthly cap: a new paid service, your call. Otherwise paid SMS with D4 in R2 |
| D22 | M7, spike early | Record in the web app | Record with the app open and the screen on (wake lock), after the spike passes on iPhone and Android; background recording with Native. If the spike fails, Record waits for Native and service estimates use the odometer only |
| D23 | M7 | Keeping recorded tracks | 30 days, then only date, km, time and bike; the owner sees the whole track, friends only if the rider chooses (D38) and without its first and last 500 m; R2 lets a rider keep one as a route |
| D24 | M8 | Admin security | Roles in `private.staff`, granted by SQL only; admin writes need MFA (TOTP); moderators review reports and flags but don't edit quests or points |
| D25 | M8 | Quest text languages | EN and LV required, RU optional (falls back to EN) |
| D26 | M9 | What earns points, how much | §6: quest 50–500 (default 100), friend challenge +50 (3 a week), official challenges and badges as set, 1 000 a day at most |
| D27 | M9 | Points terms | §6: no cash value, not transferable, expire at the end of the next calendar year, end with the account |
| D28 | M9 | Who sees check-in photos, for how long | The rider, admins, and friends allowed by "Who sees my quest progress"; kept until the rider deletes them or the account |
| D29 | M9 | XP and levels from the prototype | Drop them; points and badges only |
| D30 | M11 | Radar and speed cameras | Not built (§7): no radar layer, report, notification or map setting |
| D31 | M11 | Top lists in R1 | Top quests, and Top among friends; public Top bikers (opt-in) and Top routes in R2; never ranked by speed or km in a day |
| D32 | M11 | Apex without signing in | Yes, published partners only |
| D33 | R2 | Groups and chat | R2, together with report and moderation tools; blocks apply; messages kept 12 months |
| D34 | R2 | Own quests | R2: private or friends-only and without points; published to everyone, with points, after an admin review |
| D35 | M6 | Medical info (blood type, notes) | On the rider's phone only, never on the server; shown in the SOS sheet for whoever helps; plus a guide to the phone's own Medical ID, which works on a locked phone (§8) |
| D36 | Later | "Ask a question: AI assistant" (a new paid service) | Not before R3 brings revenue; FAQ and contact support first. When built: answers only from our FAQ and docs, no personal data sent, a monthly cost cap, labelled as AI, and anything urgent points to SOS and 112 |
| D37 | R2 | Phone login | R2 with phone verification (D4): both need paid SMS, and phone codes attract SMS-pumping fraud (CAPTCHA and limits). R1 logs in by email or Google |
| D38 | M4, M7 | Privacy defaults for the new data | My rides: only me; My bikes: only me; hide ride start and end: on (500 m); profile private and quest progress friends, as built. The bike on a ride-out card stays visible to whoever sees that ride |
| D39 | M3 | Settings rows that don't work yet | Hidden, not shown as "Later" (as Groups and Chat on Home). This also hides My location until live location (RK-032 → Native) |

## 11. Definition of done (every task)
- Works at 390×844 and on desktop; EN, LV and RU strings present, with every plural form.
- RLS policies cover every new table; tested with a second user, and admin-only writes tested with a rider and with an admin without MFA.
- New Storage files sit under `<rider id>/`, so account deletion finds them; photos are re-encoded on the phone (no EXIF or GPS).
- Unit tests for logic; one Playwright test for each new user flow.
- No console errors; Lighthouse PWA and accessibility checks pass.
- Feature IDs referenced in the commit.
