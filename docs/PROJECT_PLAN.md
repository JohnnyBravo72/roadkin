# RoadKin: project plan

## 1. Vision
A riders' app that makes every free day a good ride and no rider truly alone: plan or join a ride in a few taps, ride with your group, turn rides into quests with friends, keep your bikes in shape, and get help fast when something goes wrong.

**Primary users:** daily riders (short after-work rides), riders who like goals (quests, badges), riding groups, new riders, touring bikers. **Secondary:** trusted persons (family), business partners (places to eat and stay, moto schools, instructors, shops, rentals, bike services, tow), the RoadKin admin and moderators.

**Business model (R3):** free core app; points spent on app options or traded for partner rewards; partner listings; a Premium pass (RK-018).

## 2. New direction (8 Dec 2026)
**The team's newer clickable prototype is the target for the app**: its screens, their order and how they feel. It is colleagues' work and stays out of the public repo (`docs/inputs/netlify-prototype/`, git-ignored; ask the team for it). It is a demo with made-up data, so this plan says what we build from it, in which release, and where we depart from it. The replan of 5 Dec 2026 (the team's two sketches, also in `docs/inputs/`) still holds wherever this section doesn't change it.

**Status: approved 8 Dec 2026; M3 done 8 Dec, M4 done 10 Dec 2026.** D47, D54, D55, D58, D62 (the timing, §3), D63 (riding mode) and D65 (public holidays) with changes, and D66 (filled bike-type icons) since; all of it is in the decision log (§10). The next step is M5, on the project owner's go-ahead.

### Decided (D40–D42)
- **Tabs**: Home · Quest · **Ride** (centre) · Map · **Pitstop**. Apex is called Pitstop everywhere on screen, and `/apex` forwards to `/pitstop`. Pitstop has **Top** (routes, bikers, quests) and **Services** (places to eat, places to stay, moto schools, instructors, shops, rent, service, bike evacuation).
- **Main bike**: the rider marks one bike as Main. The centre Ride button always shows the main bike's type; with one bike, that bike's. "Which bike today?" is about one ride and never changes the main bike.
- **Groups**: riders create and join groups, with group rides and group chat, in the first release, with report, block, leave, admin removal and limits (M7).

### The prototype's other ideas, by release

| Idea | Release | Why then |
|---|---|---|
| **Home**: photo and greeting, garage card with service status, rows Groups, Friends, Chat, Saved routes, Progress, Settings | R1, each row with its feature (M4–M12) | It is the front door. A row appears once it works (D39) and shows the rider's own counts, never where anyone is (D44) |
| **Garage**: several service items per bike (chain, oil, brakes), km left, Done | R1 (M4, M8) | The Garage isn't built yet, so this costs little now and a migration later |
| **Activity rings** with goals | R1 (M8) | They only need recorded rides. The rider's own goals, per week and optionally per day; distance and ride days, not riding time; an off-season pause, and a missed week is never a failure; no points or reminders (D47). Streaks, counted in weeks, come in R2 |
| **Year calendar of km** | R1 (M8) | The same data and one screen. Km per day, no average speed (D50) |
| **Levels** | R1 (M10; D29) | A few lines on top of points |
| **Monthly themed challenge** | R1 (M11) | It is the official challenge we had planned (RK-186), one a month |
| **Daily themed challenges** | R2 | A reward every day is a streak by another name (RK-150), and seven themes need content. They return as a "theme of the day" suggestion without points (D60) |
| **Limited editions** | R1 (M11) | A badge with a start and an end date, open for at least a week so nobody rides at night or in bad weather for it (D60) |
| **Trends from other riders** | R2 | They need challenges made by riders, so moderation, and enough riders for a trend to mean something. Until then Pitstop › Top shows what is popular |
| **Route library**: ride, save | R1 (M12) | Routes reuse the quest editor and the map. 10–15 routes picked by us are useful, and safe, from day one (D57) |
| **Route library**: riders' own routes, challenge friends to a route | R2 | Riders' tracks are personal data and need review; checking that a route was ridden means comparing a recorded track with it. In R1 a route that has a quest offers that quest's friend challenge (D57) |
| **Map layers**: food, fuel, views, garages | R1 (M12) | Pitstop's partners plus our own extract of OpenStreetMap for Latvia, which also fills Pitstop categories that have no partners yet (D58) |
| **Weather screen and riding window** | R2 | A new data source whose terms need checking; nothing in R1 depends on it (D59) |
| **"Plan my free day"** | R2 | It needs the weather and a full route library to give good answers. Rules, as in the prototype (its "AI" scores a fixed list), then a paid AI once there is revenue (D36, D59). In R1, Random offers a random library route |
| **Official challenges with partner prizes** | Challenges R1 (M11), prizes R3 | Prizes have value, so they wait for the points terms and stronger anti-cheat. A safe smaller step comes first (D45) |
| **Booking, tow pick-up requests** | R3 | Partners need their own accounts for it. R1 has Call, Website and Directions |

What the prototype has and the plan leaves out or changes (radar, live riders, XP, races, "My location" as a meeting point, SOS details): D43–D51 in §10.

### Unchanged from 5 Dec 2026
- **Quests** are set routes with checkpoints. A check-in needs server-checked GPS (200 m) **and a photo taken in the app** there. A finished quest makes a card from the rider's photos to share or download.
- **Points** (append-only ledger) for quests and challenges; **badges** for km milestones and achievements. Earned from the first release, spent from R3. Never for speed (RK-150).
- **Admin area** (admin role, enforced by RLS, with MFA) with an audit log.
- **SOS with categories**: Where, What happened (accident, breakdown, out of fuel, other), Request help. Only an accident (or "someone is hurt") puts Call 112 first; Call 112 is always visible.
- **Friends**: Kin is called "Friends" in the app (D12; `kin` stays in code and database).
- **Settings** as in the second sketch (§8). Medical info stays on the phone (D35). No radar settings (D30).

Kept as built: accounts, profiles, account deletion, Friends, ride-outs (database), Russian, PWA, CI, the five-tab shell and Settings. What is reworked or removed: §9.

## 3. Releases
Full backlog with IDs: `FEATURES.md`.

| Release | Theme | Stories | Goal |
|---|---|---|---|
| R1 First release | Five tabs, Settings, friends, **groups and chat**, garage with a main bike, ride-outs, recording with rings and a year calendar, quests with photo check-ins, points, badges and levels, admin, Pitstop, **route library**, map with reports and layers, SOS, riding mode | 114 | A closed beta of 20–50 riders in Latvia uses every tab for real |
| R2 Community | Own quests, riders' routes and route challenges, trends, theme of the day, "Plan my free day", weather and the riding window, weekly streaks, Top bikers, helpers nearby, ride-out chat, comments, phone verification and login, partner offers | 23 | Riders make the content themselves |
| R3 Rewards and partners | Spending points, partner prizes and rewards, Premium pass, payments, partner self-service and booking | 17 | First revenue |
| R4 Touring | Long-ride planner, country rules, trip preparation, trusted-person check-ins | 53 | A touring biker plans and rides a multi-day, multi-country trip |
| Native | Capacitor build: background GPS, live location, crash detection, offline maps, voice in the intercom | 6 | App-store release |
| Later | "Could" stories (AI assistant, smartwatch, GPS unit, light mode, miles…) | 32 | Parked |
| Won't, Removed | Speed-camera warnings; fuel range; a merged story | 3 | Kept so old references make sense |

**Why the first release holds what it does:**
- Every tab has something real behind it, so testers judge the app as a whole, not a set of "coming soon" screens.
- What the team wants to learn about is new: groups, quests with photo proof, points, badges, the garage and its reminders. They share foundations (bikes, recorded rides, admin, the camera), so they are cheapest built together.
- SOS is on every screen, so its promise can't wait for a later release.
- Points are earned from day one but can't be spent yet. Balances and anti-cheat evidence build up while nothing of value is at stake.
- Left out, each for one big risk or cost of its own: riders' own quests and routes (moderation of content), money, prizes and rewards (payments, fraud, terms), touring (a routing provider and country data to keep up), native features (app stores).

**Order after R1** (D10): Community, then Rewards and partners, then Touring.

### R1 scope and timing (D56, D62)
**The arithmetic**, in tasks of about one Claude Code session each:

| Step | Tasks | Total |
|---|---|---|
| Still open in the plan of 5 Dec 2026 (M3 to the beta) | | 48 |
| Pitstop instead of Apex (M3) | +1 | 49 |
| Groups, group rides and chat (M7), first estimate: 7 tasks, 2 of them already among the 48 | +5 | 54 |
| Rings and year calendar (M8) | +1 | 55 |
| Route library (M12) | +2 | 57 |
| Fuel and Views layers (M12) | +1 | 58 |
| Random ride's own task, now part of the route library | −1 | 57 |
| **Before the cuts** | | **57** |
| Helpers nearby → R2 | −1 | 56 |
| Ride-out picture card → R2 | −1 | 55 |
| Four smaller cuts (below): they make tasks shorter, not fewer | 0 | 55 |
| **After the cuts** (the first estimate) | | **55** |
| Groups and chat broken down properly: 13 tasks, not 7 | +6 | 61 |
| Real bike test of recording, in spring (M13) | +1 | 62 |
| Riding mode (D63, M6): doesn't fit inside the push and inbox task | +1 | 63 |
| Groups riders create and find, with a photo (D71, M7 task 9) | +1 | 64 |
| **Open now** | | **64** |

By milestone: M3 3 · M4 4 · M5 6 · M6 6 · M7 14 · M8 6 · M9 4 · M10 5 · M11 3 · M12 6 · M13 7. Only M7 has been broken down this closely. The others may grow too, so the dates below also show a 20 % reserve (77 tasks).

**Moved out** (D56, approved):
- **Helpers nearby** (RK-104, RK-202) → R2, with phone verification. With 20–50 testers spread over Latvia hardly anyone would be within 25 km, and it brings strangers to a rider alone on the road. SOS still reaches friends and emergency contacts.
- **The ride-out picture card** (RK-241) → R2. An open ride-out can still be shared as a link.
- Smaller cuts: **road-report alerts while riding** (RK-215) → R2, the reports stay on the map; **battery saving** while recording (RK-242) → R2; **the in-app support form** → R2, an email until then; **the duplicate-photo check** (RK-243) → R3, before points can be spent (the photos are kept, so they can be compared later).

**If time still runs short**, move to R2 in this order: fuel and views layers, Random, the year calendar, Top › Bikers among friends, the monthly challenge, direct messages (group chat stays), partner quests.

**Our pace so far**, counting tasks that are finished, live tests included:

| Period | Finished | Days | A week |
|---|---|---|---|
| Everything, 29 Nov – 7 Dec (M0, M1, M2, four parts of M3) | 23 | 9 | 18 |
| After M0, 30 Nov – 7 Dec | 17 | 8 | 15 |

Three a week is a fifth of that. But nine days are a short sample, with long days and two replans in it, and what comes next is slower: M7 and M8 need two or three phones at once, M6 a domain and an email provider, M9–M13 content, partners and a lawyer. **Plan with five a week**, a third of the real pace, and measure again (pace checks, below).

| Pace | 64 tasks done | 77 (with the reserve) |
|---|---|---|
| 3 a week | 9 May | 8 June |
| 4 a week | 3 April | 25 April |
| **5 a week (the plan)** | **12 March** | **29 March** |
| 15 a week (as so far) | 12 January | 18 January |

The target stays mid-April 2027, the start of the season: at five a week the building leaves at least three weeks spare. At three a week it would miss it. What can't be sped up by coding:
1. **Moderation.** Group chat needs someone who looks at reports every day (D55).
2. **The recording test** (D22) decides whether Record and what depends on it work in the web app ("What needs recording", below). Car and recorded tracks in December (M8 task 1), the real bike in spring (M13 task 6).
3. **Content.** 15–20 quests and 10–15 routes, and partners where we can get them; an empty Services category doesn't hold up the launch (D58). Start in January; it is the team's work, not code.
4. **Law.** Privacy policy, terms, 16+ and the rules for chat (DSA, below) need a legal check. Book it for February.
5. **Winter.** Check-ins and group rides can't be tried on real rides before March.

### Milestone dates and checks (D62)
Five tasks a week from 8 December 2026, weekends included; **no work on the public holidays 24, 25, 26 and 31 December and 1 January** (D65). With the reserve, every milestone takes a fifth longer.

| Milestone | Tasks | Finished by then | Planned end (64 tasks) | With the reserve (77) |
|---|---|---|---|---|
| M3 Five tabs, Settings, Friends (what is left) | 3 | 3 | 13 Dec 2026 | 14 Dec 2026 |
| M4 Garage and main bike | 4 | 7 | 18 Dec | 20 Dec |
| M5 Ride-outs, and M8's recording test (by 31 December in any case) | 6 + 1 | 14 | 2 Jan 2027 | 6 Jan 2027 |
| M6 SOS, notifications and riding mode | 6 | 20 | 10 Jan | 16 Jan |
| M7 Groups and chat | 14 | 34 | 30 Jan | 9 Feb |
| M8 Record and progress (the other five) | 5 | 39 | 6 Feb | 17 Feb |
| M9 Partners and quest content | 4 | 43 | 12 Feb | 24 Feb |
| M10 Quest play, points and levels | 5 | 48 | 19 Feb | 4 Mar |
| M11 Badges and challenges | 3 | 51 | 23 Feb | 9 Mar |
| M12 Pitstop, routes and map | 6 | 57 | 3 Mar | 19 Mar |
| M13 Beta, by task count | 7 | 64 | 13 Mar | 31 Mar |

M13 really ends later, on fixed dates: the bike test by 10 April, the beta on 15 April.

**Holidays** (D65): the five public holidays move every date from M5 on by about five days. The recording test's car drives can still be done before 24 December if there is time; they must be done by 31 December.

**Not tasks, but dated.** Work for people, not for Claude Code sessions. The owner is a role; names can be added in the team's own notes, but the moderators' names never go into this public repo (D55).

| What | Owner | By | Why then |
|---|---|---|---|
| Two moderators named | Project owner | **10 January 2027** | They set up their sign-in codes after M7 task 2 (planned about 13 January) and are needed for M7's live test (planned end 30 January) |
| Team OK on the bike-type icons (M4 tasks 2 and 6, D16, D66) | Team | **15 January 2027** | The line icons went to the team on 9 Dec 2026; the filled set (D66) replaces them: the project owner approved it on 10 Dec 2026, and it goes to the team. M4 ships without waiting (project owner); any change the team asks for follows as a small fix |
| Partner outreach starts | Team (partnerships) | **January 2027** | Partners need weeks to agree; their listings go in once the partner editor ships (M9 task 1, about 7 February). A category without partners shows OpenStreetMap places or stays hidden, so it doesn't block the launch (D58) |
| Quest and route content: **8 quests and 6 routes** | Team (content) | **M12's planned end, 3 March** (19 March at the latest) | Stage 2's minimum. Routes as GPX, texts in English and Latvian (Russian optional, D25), photo rules: prepared from January, entered once the quest editor (M9 task 3, about 10 February) and the route editor (M12 task 3, about 26 February) ship. The full beta wants 15–20 quests and 10–15 routes (M13 task 1) |
| Legal check: privacy policy, terms, 16+, chat rules | Project owner (books a lawyer in January) | **February 2027** | Stage 1 can't open without it. So M13 task 2's drafts are written right after M7, about 30 January, ahead of their milestone; the final text follows the check |
| Also needed: past-ride GPX files, with each rider's OK | Team | 20 December 2026 | The December recording test (M8 task 1) |
| Borrow an iPhone for the recording test | Project owner | **20 December 2026** | M8 task 1 has only an Android phone so far. The iPhone's owner can do the two parked trials alone and can be the passenger on the drive. No iPhone by 31 December: see §10, Open risks |
| Also needed: own domain and an email provider account | Project owner | 30 December 2026 | M6 task 1, planned about 3 January (D9; about €10–20 a year) |
| Also needed: two motorcycles, two riders and two phones | Team | Booked by 1 March 2027 | The bike test, late March to 10 April (M13 task 6) |
| Also needed: Supabase Pro | Project owner | Before 15 April 2027 | M13 task 5 (D8; $25 a month) |

**Pace checks.** The pace is the number of these tasks finished, live tests included, over the weeks since 8 December. Tasks found on the way are added to what is left, not to the pace.
- **After M4** (planned 18 December): the first measurement. Seven tasks are too few to re-plan on. *Measured 10 Dec 2026, when M4 was done: 7 planned tasks closed in the 3 days since 8 December, live tests included, where five a week gives about 2; 3 found tasks on the way (3 of the 13 reserve). No re-plan, as planned: the dates stay, and the time gained is a buffer.*
- **Closed so far**: the task count in §10 keeps planned and found tasks apart, with the close dates.
- **15 January 2027, fixed**, wherever we are: on plan means **23 tasks finished** (M6 done and three tasks into M7; the public holidays taken out). **Under five a week, we re-plan then**: new dates at the real pace, the cut order until mid-April fits, one stage or two, new triggers.

**Triggers**: a milestone's date with the reserve, plus two weeks.

| | Planned | With the reserve | Trigger | If it isn't done by then |
|---|---|---|---|---|
| M7 | 30 January | 9 February | **23 February** | The April opening stops waiting for groups and chat. M7 stops at its next safe place, M8 goes first, and groups and chat open as an update once M7's live test has passed (task 14), never half-moderated |
| M8 | 6 February | 17 February | **27 February** (by the rule 3 March; capped, below) | **The beta opens in two stages** |

M8's trigger can't go past 27 February, even in a re-plan: the 25 tasks of M9–M13 need six weeks with the reserve, and the last of them ends on 10 April. Since D65 that limit is the trigger itself, ten days after M8's date with the reserve (since D71).

### What needs recording
The December test (M8 task 1) and the spring bike test (M13 task 6) are about Record only: an app that follows a whole ride with the screen on. A quest check-in is one GPS reading and one photo while standing still, so it doesn't depend on them.

| | Needs recording? | If the bike test fails |
|---|---|---|
| Record, ride history, km this month and season | Yes | Gone until Native |
| Rings, off-season pause | Yes, all of it | Gone until Native |
| Year calendar | Yes, all of it | Gone until Native |
| My rides for friends, hidden ride ends | Yes | Nothing to show or hide |
| Quests and check-ins, completion cards | **No** | Stay |
| Points and levels | **No**: they come from quests, challenges and badges, never from km | Stay |
| Badges | Only the distance ones (1 000 km…) and limited editions given for a ride (First Ride of Spring, Season Closer) | Quest, theme, community and garage badges stay; those two limited editions are given for a check-in instead |
| Challenges | Only official ones with a km goal | Friend challenges and monthly challenges for quests or checkpoints stay |
| Service reminders | Only the automatic km | Stay, by date and by the odometer the rider types in |
| Route library | Only the route drawn while recording | Stays: directions, GPX, save, post, Random |
| Riding mode: only safety alerts while riding (RK-123, RK-248) | **No** since D63: Start ride and joined ride-outs turn it on; from M8 recording does too | Stays |
| Friends, ride-outs, groups, chat, SOS, Pitstop, map and reports, Top lists | No | Stay |

**So if the bike test fails, stage 2 still has**: quests, check-ins and completion cards; points and levels; all badges but the distance ones; friend and monthly challenges; Pitstop, routes, the map and road reports; service reminders by date and typed odometer. It loses Record, the rings, the calendar and everything counted in km. The same list holds for a beta in one stage. If the December test already fails, M8 tasks 2, 3, 5 and 6 aren't built.

### The beta in two stages (only if M8 isn't done by 27 February)

| | Stage 1: Ride together | Stage 2: Quests and places |
|---|---|---|
| Opens | 15 April 2027 | 15 June 2027, before Midsummer (15 May is an option, below) |
| Testers | 10–15 riders we know, by invite | 20–50 |
| What works | Friends, Garage and main bike, ride-outs, SOS, groups, group rides, chat (M3–M7) | Plus Record, rings, calendar and service reminders (M8, if not there yet), quests and points, badges and challenges, Pitstop, routes and the map (M9–M12) |
| What doesn't yet | Quest, Map and Pitstop show their "Soon" cards | What the cut order above moved to R2 |
| Must be ready | M6 and M7 with their live tests passed; two moderators with MFA; privacy policy, terms and 16+ after the legal check; FAQ and a support address; Supabase Pro (M13 tasks 2–5) | The bike test done (M13 task 6; if it failed, stage 2 opens without recording, as listed above); one quest ridden from start to finish on a real road; at least 8 quests and 6 routes; the points rules page |
| We want to learn | Do riders find each other, post rides and turn up? Is moderation bearable? | Do quests and points bring riders back? |

- **Record isn't a condition for stage 1.** It joins as an ordinary update once M8 is done and the bike test has passed.
- **If M7 missed its trigger** (21 February), stage 1 doesn't wait for groups and chat.
- **15 May instead of 15 June** is an option if the bike test passes early and the rest of stage 2 is ready; at the planned pace that means M8 done by about 3 April. The project owner decides; until then it is 15 June.
- **If something in stage 2 isn't ready by 15 June**, it is left out, in the cut order; the date doesn't move.
- It is the same app and the same accounts: nothing is reset between the stages, and stage 1's testers stay in stage 2.
- What it buys: one stage in mid-April needs 3.6 tasks a week; two stages need 2.4.

**Chat and the law** (for the legal check). The EU Digital Services Act gives small companies a pass on the rules for large platforms, but its rules for anyone who hosts users' content appear to apply at any size: a way to report illegal content (Art. 16) and a reason given to a rider whose content or account is restricted (Art. 17). M7 tasks 3–5 build both.

## 4. Release 1 milestones
Each milestone ends with working, deployed software. Do them in order. One Claude Code session per task is a good size.

**Milestone numbers moved twice.** Older migrations, commits and code comments use the old ones:

| Until 4 Dec | Plan of 5 Dec | Now (8 Dec) | What |
|---|---|---|---|
| M2 task 6 (M2.6) | M3 tasks 3–4 | M3 tasks 3–4 | Friends: app |
| M2 tasks 7–11 | M5 tasks 1–5 | M5 tasks 1–5 | Ride-outs: app |
| M2 task 12 | M5 task 6 | R2 (RK-241) | Share card |
| M2 task 13 (M2.10 in `*_ride_outs.sql`) | M5 task 7 | M5 task 6 | Ride-out cleanup |
| M5 | M6 | M6 | SOS and notifications |
| M6 | M8 tasks 1 and 6 | **M7** tasks 1–5 | Staff, report and moderation |
| — | R2 | **M7** tasks 6–13 | Groups and chat |
| — | M7 | **M8** | Record and progress |
| M4 | M8 tasks 2–5 | **M9** | Partners and quest content |
| M4 | M9 | **M10** | Quest play and points |
| M4 | M10 | **M11** | Badges and challenges |
| M3 | M11 | **M12** | Pitstop, routes and map |
| M7 | R2, M12 | R2, **M13** | Weather; FAQ and polish |
| M8 | M12 | **M13** | Beta |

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
7. Nightly cleanup of abandoned sign-ups: a `pg_cron` job (built into Supabase, no extra cost) deletes accounts that were never confirmed and never signed in, 7 days after the latest sign-up (signing up again restarts the 7 days); their empty profile goes with them (they can't have uploaded files). Google accounts, confirmed accounts and anyone who has ever signed in are never touched; nor are invited, SSO or anonymous accounts, or any that own a Storage file. A second job keeps 30 days of pg_cron's run history. Migration with pgTAP tests; the privacy policy (M13) mentions it. Signing up again later simply starts a new account.
8. Finish an abandoned sign-up (RK-154): signing up again with an address whose account was never confirmed sends a new code and opens the code step, also within Supabase's one-minute wait between emails (the code step then counts down instead of showing an error). The password chosen this time is the one that works after confirming. A confirmed address still gets exactly the same answer as a new one, so the app never reveals that an account exists.

Done when: a new user can sign up with Google, edit profile with photo, sign out, reset password, delete the account, and finish a sign-up they abandoned.

### M2. Kin and ride-outs: database, and Russian (RK-155…RK-162, RK-106 Block, RK-017 Russian, RK-133, RK-146, RK-147)
**Done 6 Dec 2026.**

Planned 4 Dec 2026; closed after task 5 by the first replan (5 Dec 2026), its app tasks moved (table above). "Kin" is the code name: the app calls them Friends from M3 (D12). Data model and rules: ARCHITECTURE.md §4–§6.

**Team feedback (5 Dec 2026).** Connecting with Kin must be as simple as on Facebook, Instagram or LinkedIn: our audience is younger riders, and invite codes feel too complicated. Kin becomes a **mutual request** (send a request, the other rider accepts), not a one-way follow, because Kin see Kin-only rides. Added: @handles, a "Who can find me" setting, search, rider profiles, a personal QR code, "Riders you've ridden with" suggestions, incoming and outgoing requests, limits against request spam, and **Block** (RK-106; Report comes in M7). Invite links stay for friends not on RoadKin yet and now start a normal request. Existing Kin links and open invites are kept. **No phone-contact import** (GDPR). Decisions O–W agreed 5 Dec 2026 (O with one change: typing a rider's full @handle finds `link` riders too). User-facing words such as the app's name and "Kin" live only in the i18n files, since both may be renamed.

**Russian (5 Dec 2026).** Russian becomes the third language (decision D1) in a task of its own before the Kin screens, so every new screen is built in English, Latvian and Russian from the start.

Decisions (4 Dec 2026), still in force for ride-outs:
- **A. Kin in M2, minimal**: invite links and codes only (task 1). *Replaced on 5 Dec 2026 by the team feedback above and decisions O–W.*
- **B, C.** RK-101 → Native, RK-134 → later (now Random, M12).
- **D. "Nearby" = any signed-in rider**, not only verified riders. When verification arrives (R2), decide whether joining non-friend rides needs it.
- **E. Joining**: Kin join a Kin ride instantly; on `nearby` and `everyone` rides a rider requests and the leader accepts or declines.
- **F. Exact meeting point**: only the leader and joined riders, whatever the visibility (Kin too: they get it with one tap).
- **G. Approximate area**: the meeting point snapped to a grid of about 2 km; distances to non-members in whole km, measured from the area.
- **H. Public link preview**: only `everyone` rides, only by link (never listed); a signed-out visitor sees the approximate card and the leader's **first name only** (no photo, no bike), and signs in to join. *Changed 11 Dec 2026: the first name only if the leader is findable by name, otherwise "a RoadKin rider"; the page is `noindex`.*
- **I.** Riders who can see a ride-out see its leader's name, photo and bike even if the leader's profile is private; the form says so. *Changed 11 Dec 2026: the bike only as the rider's Privacy › My bikes allows (D38).*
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
- **R. Block** (asymmetric, silent): the blocked rider can't find the blocker, open their profile or link, request them or see their rides. The blocker can't request or join the blocked rider's rides and doesn't see them in the feed, but still sees the blocked rider in other leaders' member lists (to avoid them there); the blocked rider doesn't see the blocker there (they count toward "+N"). Blocking ends the Kin link, deletes the blocker's requests to the blocked rider and declines theirs (since M3.3a: declined, not deleted, so to them it still looks open, like any silent decline), removes the blocked rider from the blocker's upcoming rides (declined) and takes the blocker off the blocked rider's upcoming rides (left). Nobody is told. Unblocking doesn't bring Kin back. The signed-out public preview can't know who is looking (first name only, decision H). From R1 blocks also cover groups, chat, challenges, SOS help requests and Top lists.
- **S. Personal QR and link**: a QR request, not instant Kin, so a QR posted online can't make strangers Kin. The link holds an unguessable token, `/roadkin/#rider=<token>`, which the rider can reset.
- **T. Invite links** for friends not on RoadKin yet: opening one (after sign-in) turns it into an incoming request from the inviter, answered like any other. The typed code stays as a small "Got a code?" fallback, because an installed iPhone app opens links in Safari.
- **U. @handles**: 3–20 characters, `a–z`, `0–9`, `_` and `.`, starting with a letter, case-insensitive and unique; reserved names (`roadkin`, `admin`, `support`, `sos`…) refused. Existing and new riders get a generated one (`rider_k7qm4x`) and a "Pick your @handle" card until they change it.
- **V. Suggestions**: riders joined on the same ride as you (leader included) that departed in the last 30 days (rides are deleted after 30 days), not Kin, not blocked either way, `findable_by` not `nobody`.
- **W. No phone-contact import** (GDPR). No "Kin in common" yet (it reveals who knows whom).

Russian (decided 5 Dec 2026):
- **X. Emails in the rider's language.** The app saves the rider's language on the account, in Supabase user metadata (`language`), which the email templates read: at sign-up, after signing in, and when a signed-in rider switches language (every switch and every sign-in, also without a reload). A device where the rider never chose a language follows the account instead (a new phone), so signing in never overwrites it with the default. `profiles.language` stays unused for now; push (M6) reads the metadata or syncs it. Each auth email template picks Russian, Latvian or English from it; a missing or unknown value gets English. A password reset asked while signed out uses the language last saved on the account. A Send Email Hook (our own provider, a new API key) is reconsidered when D9 moves to our own domain.
- **Y. Russian in Oswald and Inter.** Big Shoulders Display and Instrument Sans have no Cyrillic, so in Russian the whole text (Latin letters and digits too) uses Oswald for headings and Inter for body text, never two fonts in one line. Their Latin files join the offline shell (about 77 KB). *Replaced 11 Dec 2026 by D70: Unbounded and Onest have Cyrillic, so every language uses the same two fonts.*
- **Z. Wording.** Informal «ты». Ride-out «Выезд», rider «райдер», @handle «ник», quests «Квесты». "Kin" stayed in Latin letters with no case ending; with D12 it becomes «друзья» and that rule goes. Everything else waits for a native speaker in `docs/RU_REVIEW.md`.

Tasks:
1. **Kin links (minimal, RK-155).** `kin_links`, `kin_invites`; invite by link or code, see who sent it, accept, list, remove; accepted Kin read each other's profiles. **Done 4 Dec 2026** (live two-account test passed).
2. **Ride-out tables and read rules.** `ride_outs`, `ride_meeting_points`, `ride_members`, the visibility helper, RLS, the read functions (feed, detail, mine, members, public preview); pgTAP for every row of the visibility table and for decision J's member rows. **Done 4 Dec 2026.**
3. **Write rules.** Functions to post, edit, cancel, request, leave, accept or decline, and remove a rider; limits, with the 3-upcoming limit under a per-leader lock; capacity under concurrent joins; instant Kin joins, no re-request after a decline; a new time or meeting point clears every member's "Got it"; direct writes refused. pgTAP races over two real connections (dblink, tests only). **Done 4 Dec 2026.**
4. **Kin requests and Block: database** (RK-155…RK-162, RK-106). One migration (`*_kin_requests.sql`): @handles and `findable_by` on `profiles`; `kin_requests`, `rider_blocks`, the personal link token; search, requests, answers, withdraw, suggestions, block and unblock as functions; blocks honoured by the profiles, ride-out and member read rules; invites now open a request; the nightly job also clears old requests. pgTAP for every rule, and a dblink race for the daily limit. **Done 5 Dec 2026** (pushed to the hosted project).
5. **Russian as a third language** (RK-017, decisions D1, X–Z). `src/i18n/ru.json` with every key and Russian plural forms; the switch EN | LV | RU; every screen checked at 390×844 in all three languages; Russian text in Oswald and Inter, with a test that every character has an offline font; auth emails in the rider's language, redesigned as branded HTML emails whose subject starts with the code; `docs/RU_REVIEW.md`. **Done 6 Dec 2026**: merged to `main`; the three templates and subjects pasted on the dashboard (`supabase/templates/README.md`); a live test of each email in EN, LV and RU (9 of 9), each checked against the language saved on the account. The live test found that switching back to a language saved earlier, or signing in again after the account's language changed, saved nothing until the page was reloaded; fixed with two tests that replay it.

### M3. Five tabs, Settings and Friends (RK-163, RK-164, RK-155…RK-162; D12, D13, D14, D39, D40, D52)
1. **Five tabs.** Tab bar Home · Quest · **Ride** (raised orange centre) · Map · Apex (DESIGN.md §4). New paths `/ride`, `/apex`, `/friends`, `/settings`; old ones redirect (`/ride-out` and `/adventure` → `/ride`, `/garage/kin` → `/friends`, `/garage/profile` → `/settings/profile`, `/garage/delete-account` → `/settings/delete-account`). Home as in the sketch: Garage card (filled in M4), Friends (request badge), Progress and Awards (filled in from M8), Settings; Groups and Chat appear only when they ship (M7), never as dead buttons. Quest, Ride, Map and Apex get their sketch layout with honest "coming" states. **Settings** as in the second sketch (§8), with only the sections that work so far: Account and profile (name, @handle, photo; login by email or Google; password; log out; delete account), Privacy (My profile, My quests and badges, Who can find me, Blocked users from task 3), Units and language (language only), About (version, licences). Later sections join when their milestone ships; no "Later" rows (D39). The Garage keeps only bikes (M4). The Adventure and Weather screens go (D14). Placeholder texts and code comments that name old milestones (the SOS sheet's "M5", intro slide 3) are updated. EN/LV/RU, screens e2e at 390×844. **Done 6 Dec 2026**: merged to `main` as version 0.3.0 (Settings › About shows the version and the commit). Passed the live phone test: tabs and "Soon" states; a Privacy choice saved and changed back; a reserved @handle refused and a free one picked (locked for 30 days); a new account signed up; a password changed by an emailed code and used to sign in; an old address redirected; a language switch saved on the account. Getting the phone onto the new version took two full restarts instead of one tap on the prompt (task 5).
2. **Friends wording** (D12): every "Kin" in the three language files becomes Friends / Draugi / Друзья; keys stay `kin.*`, database answers stay `kin.*` codes; the sign-in tagline keeps "kin" as wordplay on the app's name. `RU_REVIEW.md` updated. **Done 7 Dec 2026**: a unit test keeps "Kin" off every screen except the app's name and that tagline. Live check on the phone: Home and the Friends screen in Latvian (Draugi, DRAUGI) and Russian (Друзья, ДРУЗЬЯ); two Latvian wordings changed after it ("Jūs abi redzat…", "izbraucienus, kas paredzēti tikai draugiem").
3. **Friends: app** (was M2.6; RK-158…RK-162, RK-106 Block). Split in two on 7 Dec 2026; "Add friend" on ride member lists moved to M5 task 3, where the lists are built.
   - **3a. Requests, Find and Block.** Friends from Home in three sections: My friends, Requests (Accept / Decline, Withdraw; the count on Home's Friends row), Find (search by name or @handle, "Riders you've ridden with" only when there are any, "Got a code?", Invite a rider). Invite links and codes become the inviter's request (`open_kin_invite`; `accept_kin_invite` stays in the database until task 4). A rider screen (photo, name, @handle, motorcycle; one action by relationship; Block, confirmed in a sheet first) and Settings › Privacy › Blocked riders with Unblock. Live updates: a migration (`*_kin_live.sql`) sends an empty private broadcast to a rider's own topic, never a row, and only to riders a change may reach; a silent decline or a block is never told to the sender or the blocked rider (pgTAP `kin_live.test.sql` proves who is told). A block now declines the blocked rider's open request instead of deleting it, so it still looks open to them (decision R). **Done 7 Dec 2026**: merged to `main`, the migration applied to the hosted project. Passed the live test with two accounts (phone and browser): a request arrived without a reload; a decline and a block changed nothing on the sender's screen, before or after a reload, and the hosted project's signal log shows that only the rider who did it was told; Blocked riders and Unblock; friends at once after that, live on both screens. Note: 3a's commits name RK-159 by mistake; My QR (RK-159) is 3b.
   - **3b. My QR** (RK-159): show, share and reset my QR and link; scan another rider's with the camera in the app. Two buttons above the Friends tabs, My QR and Scan (a fourth tab doesn't fit a small phone in Latvian or Russian). A scan or an opened link (`#rider=<token>`) opens the rider's screen, where Add friend sends a request; a link opened signed out waits until sign-in. No migration: the database has had the links since M2.4. One library, `qr`, draws and reads codes (two were approved on 7 Dec 2026); the reading part is downloaded only once the camera is open. **Built 7 Dec 2026. Done 8 Dec 2026**: in M3's live test a second device scanned the phone's QR with its camera, opened the rider's screen, and the request was accepted.
4. **Ask once** (RK-164, D13). After the first sign-in, and once for every existing rider: "Pick your @handle", then "Can riders find you by name?" with two equal buttons and nothing pre-selected; closing it keeps `link`. `profiles.find_me_asked_at` makes it once per account, not per device. Then the live two-phone test; a later migration drops `accept_kin_invite` (contract step).
   **Built 8 Dec 2026**: migrations `*_find_me_asked.sql` (the column; riders who had already changed Who can find me count as asked; a change there later counts too; `answer_find_me()`) and `*_drop_accept_kin_invite.sql` (the contract step, in the same task: nothing has called it since 3a went live). The card covers the screen and the tab bar; the SOS pill stays and works over it; Escape on the card closes it, but in the SOS sheet over it only the sheet. Tests: pgTAP `find_me_asked.test.sql` (20) and `kin.test.sql` moved to `open_kin_invite` (70); unit 582 of 582; e2e 303 of 303 (one skipped, as before), with Ask once in every language at 390×844 and 375×667. **Done 8 Dec 2026**: CI's database tests 625 of 625; both migrations applied on the hosted project through the SQL Editor and checked read-only; the types generated from it match `database.types.ts`. Live test (main account on the installed phone app, a new account on a second device): the phone took 0.3.2 with one tap on Reload; the main account, whose handle was already picked, got only the question with the SOS pill above it and said yes; the new account picked @rider_123 and said no; it couldn't be found by its name or by part of its handle, only by the full handle, while the main account could be found by name; friends by name search, by @handle and by QR, each accepted live on the other screen; after a full restart the card didn't come back.
5. **App updates in one tap** (small; found in task 1's live test; best done before task 4's two-phone test). The prompt "A new version of RoadKin is ready" works, but the installed app only looks for a new version when it really starts. Brought back from the background, as riders usually open it, it keeps the old version and never asks. After a real start the prompt waits until the new version has downloaded (about 1.3 MB). And for up to 10 minutes after a deploy, GitHub Pages' cache can still hand out the old `sw.js` (`Cache-Control: max-age=600`). The way round it was to close the app twice: the first start downloads the new version, the second runs it. Fix:
   - look for a new version whenever the app comes to the front (`visibilitychange`) and every hour while it is open (`registration.update()`, vite-plugin-pwa's periodic check), so the prompt appears within seconds and one tap on Reload updates. It still never reloads by itself (an SOS may be open);
   - since task 1 every build carries its commit (`__APP_BUILD__`), so a docs-only push to `main` also ships a "new version". Stamp the last commit that changed the app instead (or skip the deploy when only docs changed), so riders are asked only when something changed;
   - unit tests with a fake registration (a check on coming to the front, and hourly); live test: deploy, wait until GitHub Pages serves the new `sw.js`, bring the app to the front, one tap.

   **Done 7 Dec 2026** (version 0.3.1). The app asks for a new version when it comes to the front, when it comes back online and every hour while open, at most once a minute and never offline (`src/pwa/watchForUpdates.ts`). The build carries the last commit that changed the app (`scripts/buildStamp.ts`), so a docs-, test- or database-only push ships the same `sw.js` and nobody is asked. Live test: the phone took 0.3.0 · 189348a the old way one last time; then 0.3.1 was deployed, and once GitHub Pages served its `sw.js`, the app brought back from the background showed the prompt and one tap on Reload gave 0.3.1 · 08555d8.

6. **Pitstop instead of Apex** (small; RK-163, D40, D52). The fifth tab is called Pitstop on every screen: EN Pitstop, LV Pitstops, RU «Пит-стоп». `/apex` joins `movedPaths` and forwards to `/pitstop`. The screen, the i18n keys (`nav.pitstop`, `screens.pitstop.*`) and the tests are renamed too: nothing in the database uses the word, so now is the cheapest time. The Soon cards say Top (routes, bikers, quests) and Services (the eight categories); the tab's icon follows the prototype. `RU_REVIEW.md` is updated, and a unit test keeps "Apex" off every screen. **Built 8 Dec 2026**: the tab has the trophy icon; Services is one Soon card naming the eight categories (as parts they don't fit one line in Latvian and Russian). Unit tests 568 of 568, e2e 294 of 294 (one skipped, as before), including word fit in LV and RU at 390×844 and 375×667. **Done 8 Dec 2026**: in the live test `/apex` opened Pitstop on the phone.
7. **Withdraw in two taps** (found in M3's live test, 8 Dec 2026; RK-160, decision P). A withdrawn request means the rider can't ask that rider again for 30 days, but Withdraw took effect on the first tap without saying so: in the live test a tap withdrew a request just sent, and the next one was refused until 7 January. Now Withdraw needs a second tap, like Remove, and the first tap says what it costs: on the rider's screen "you can't ask them again until 30 days after you sent it", under Requests the date. **Built 8 Dec 2026**; unit 582 of 582, the Friends and signed-in e2e 98 of 98 (one skipped, as before), with the tapped-once states in every language at 390×844 and 375×667. A found task: it doesn't count toward the pace. **Done 8 Dec 2026**: on the phone (0.3.2 · 1c25d1e) the first tap showed "Tap again to withdraw" and the 30-day note, and only the second tap withdrew.

**M3 done 8 Dec 2026.**

Done when: the five tabs are live, the last one as Pitstop, and an old `/apex` bookmark opens it; two phones become friends by name search (both said yes), by @handle and by QR; a rider who said no can't be found by name; a new version reaches a phone with one tap.

### M4. Garage and main bike (RK-165…RK-171, RK-209, RK-220, RK-221, RK-024 changed, RK-026 removed; D15, D16, D38, D41)
1. **Bikes: database.** `bikes` (manufacturer, model, type, cc, `is_main`), `bike_service_items` (owner only: chain, oil, brakes… each with its interval in km and months and when it was last done), `odometer_readings`, Storage bucket `bike-photos` (`<rider id>/<bike id>/…`, so account deletion finds them). **Main bike**: exactly one per rider who has bikes; the first bike becomes Main, `set_main_bike` moves it, deleting the main bike makes the latest added one Main. Privacy › My bikes (RK-209, `profiles.bikes_visibility`): only me (default), friends, or everyone who can see my profile (D38); a ride-out still shows the bike for that ride to whoever sees the ride, and the form says so. Read functions show a bike label instead of `profiles.bike_model` (`private.bike_label`: the bike picked for that ride, else the main bike). Each profile's `bike_model` text becomes its first bike, and so its main bike (the text as model; manufacturer and type empty until the rider completes them, D15). pgTAP, including one main bike under two changes at once, visibility, blocks and account deletion. **Built 8 Dec 2026** (`*_bikes.sql`): as planned, with two choices made on the way: a bike's model takes up to 80 characters, like the motorcycle text it replaces; on ride-outs the bike shows to whoever sees the ride, whatever My bikes says (D38), everywhere else (cards, friends list, invites) only as My bikes allows, so a friend who saw a rider's motorcycle text before no longer sees a bike until the rider chooses. Until task 4 a change to the old text in Edit profile carries over to the bike made from it. pgTAP in CI 686 of 686, with `bikes.test.sql` (52) and `bikes_races.test.sql` (9: two first bikes at once, two "set as main" at once). CI's first run caught that the column grants needed a revoke first (Supabase gives new tables in full), fixed in a second commit. Applied on the hosted project on 9 Dec 2026 through the SQL Editor and checked read-only: the four tables and the private `bike-photos` bucket are there, and every rider who had a motorcycle text has it as their main bike; the types generated from it match `database.types.ts` (two lines in another order).
2. **Bike-type icon set** (D16): one 24 px, 1.8-stroke icon for each of the nine types in `icons.svg`, shown on StyleCheck; the team reviews them before task 3 ships. **Built 8 Dec 2026**: eight new icons; "other" and a bike without a type use the generic `moto`. Unit and style check e2e tests pass. Waiting for the team's review on `/style-check` (the sport bike's fork and the naked bike's headlight are the weakest at 20 px). *9 Dec 2026: M4 doesn't wait for it (project owner). The icons went to the team that day; their OK is a dated item, due 15 January 2027 (§3). 9 Dec, after the live test: the project owner found them too plain; redrawn filled in task 6 (D66).*
3. **Garage: app, and Home.** Garage list from Home with a "Main" pill on the main bike and "Set as main" on the others; add and edit a bike (manufacturer, model, type picker with icons, cc, odometer, service items), up to 6 photos per bike through the avatar pipeline (re-encoded, no EXIF or GPS), delete. **The Ride button shows the main bike's type** (D41) and changes the moment another bike is set as Main; kept on the phone, so it is right offline too. Home as in the prototype: the rider's photo and greeting, the garage card for the main bike (photo, name, "All good" / "Service soon" / "Service due", next service by date or km), then the rows that work. "Complete your bike" for migrated bikes. Delete account's list of what goes names the bikes and their photos instead of the motorcycle and fuel range (still listed in M3's live test).
   Split in two on 8 Dec 2026 (the planned count stays the same): **3a. Garage: bikes, photos, the main bike** (list, add, edit, delete, photos, odometer, Set as main, Complete your bike). **Built 8 Dec 2026**: unit 600 of 600; e2e `garage.spec.ts` 12 of 12, with every Garage screen in EN, LV and RU at 390×844 and 375×667. **3b. Service items, Home and the Ride button** (service items with Done, the Home card and greeting, the Ride button's icon, Privacy › My bikes, the Delete account list, Edit profile without motorcycle and fuel range). **Built 8 Dec 2026, so task 3 closes**: as planned, with two choices made on the way: service items are added on the bike's page once the bike exists (not in the bike form) and nothing is prefilled, because intervals differ too much between bikes; Done asks the odometer now and saves a new km as a reading from the service. The Ride button's type is kept on the phone with the rider's id and removed on signing out. Unit 629 of 629; e2e 328 passed (1 skipped as before), with `garage.spec.ts` 17 of 17 (service items with Done, Home and the Ride button across a change of main bike, a restart and signing out, My bikes, and Home and the service screens in EN, LV and RU at 390×844 and 375×667). The task 3a commit failed CI's formatting check (Prettier); fixed in the 3b commit. **Done 9 Dec 2026**: merged to `main` as version 0.4.0 (#5). Live test on the phone (0.4.0 · 9c60e31) and a second device: the bike made from the motorcycle text was completed with a type and a photo, and the Ride button took its type as soon as it was saved; an oil item put Home's card on Service soon; a second bike set as Main changed the Ride button at once, and Home followed; the second account saw no bike while My bikes was Only me, and the main bike's name once it was Friends. The live test found that the cards on a bike's page had no inner spacing and that Delete bike looked like a text link (task 5); the project owner found the bike-type icons too plain (task 6, D66).
4. **Contract step.** With the app from task 3 on `main` (it no longer reads or writes them), a migration drops `profiles.bike_model` and `profiles.fuel_range_km` (RK-026). `my_profile()` returns the row type, so it follows; update the column grants, pgTAP, ARCHITECTURE.md §4–§5 and `database.types.ts`, as M1 task 6 did for `avatar_url`. **Built 10 Dec 2026** (`*_drop_bike_model.sql`): drops the trigger `profiles_sync_bike_model`, its function and both columns; their grants and check constraints go with them. Checked on the hosted project first (read-only): no other function, policy or view uses them. The read functions keep their `bike_model` output column, which is the bike label. pgTAP: `bikes.test.sql` checks that the columns, the trigger and the function are gone (53); the Friends, requests and ride-out tests set up bikes instead of the old text. Unit 630 of 630; pgTAP in CI 687 of 687 (the first run stopped at a ride-out test whose `$$` an edit had turned into `$`; fixed in a second commit). **Closed 10 Dec 2026**: applied on the hosted project through the SQL Editor and checked read-only (both columns, the trigger and the function gone; bikes and profiles untouched); the types generated from it match `database.types.ts` exactly.
5. **Bike page: spacing and Delete bike** (found in M4's live test, 9 Dec 2026; RK-165). The cards on a bike's page (Main, Service, Photos, Odometer) had no inner padding, so their text touched the cards' left edge, and Delete bike was a text link under Edit bike. Now the cards have the same 16 px padding as the Friends cards, and Delete bike is a ghost button like Edit bike, with a new bin icon; the first tap turns it gold ("Tap again to delete"), never red. **Built 10 Dec 2026**: `garage.spec.ts` now checks the cards' inner spacing and that Delete bike is as wide and as tall as Edit bike (17 of 17). A found task: it doesn't count toward the pace. **Done 10 Dec 2026**: merged as 0.4.1 (#6); on the phone (0.4.1 · 637e50b) the cards keep their text off the edges, and Delete bike turned gold with "Tap again to delete" on the first tap and back on a tap elsewhere.
6. **Filled bike-type icons** (found in M4's live test, 9 Dec 2026; D66, D16, D41). The project owner found task 2's line icons too plain and chose solid filled silhouettes for the bike types only. Nine symbols redrawn on the same grid: filled bodies, tyres as rings with a hub, real proportions; the enduro's tyres are knobbly and the classic's wheels spoked. "Other", a bike without a type and the Ride button without a bike use the new filled `bike-other`; the line `moto` stays everywhere else. **Built 10 Dec 2026**; a unit test checks that every bike-type icon is filled. A found task: it doesn't count toward the pace. **Done 10 Dec 2026**: the project owner approved the screenshots and merged #6; on the phone (0.4.1) the Ride button and the Garage show the filled icons.

Done when: a rider adds two bikes with photos and sees the main bike's next service on Home; setting the other one as Main changes the Ride button's icon; friends see the main bike on cards; the old columns are gone.

**M4 done 10 Dec 2026**, eight days before its planned end (18 December). Live check of 0.4.1 also: Edit profile still saves without the old columns.

### M5. Ride-outs on the Ride tab (RK-133, RK-135, RK-146, RK-147, RK-100, RK-102, RK-170, RK-173; D18, D46)
1. **Map point picker** (was M2 task 7). MapLibre + OpenFreeMap, loaded only when opened; tap or drag a pin; attribution; the "near you now" hint. Map, quests, routes and admin reuse it. **Built 10 Dec 2026**: `MapPicker` and `useMapPicker` (`src/features/map/`), opened in the bottom sheet, so Back, Escape and the close button cancel it like every sheet. MapLibre GL JS 6 (BSD, no key) and OpenFreeMap's Liberty style, which names fuel stations, cafés and car parks; the library (about 300 kB zipped) downloads only when a map opens and stays out of the offline precache. Tap to put the pin, drag it, or Pin the middle of the map (also the keyboard's way); Show where I am moves the map, never the pin. The credit on every map: OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors, translated like Settings › About, never collapsed, each link 44 px tall; the app sets this wording because OpenFreeMap's own says "Data from OpenStreetMap". A pin within 300 m of the phone gets "Meet at a public place…"; the phone's position stays on the screen. ARCHITECTURE.md (Maps) names the fallback if OpenFreeMap goes down, after measuring a Latvia map: 176 MB up to zoom 14, so not one file on GitHub (100 MB limit per file) but small tile files on a second GitHub Pages site. On the style check page until M5.2 puts it in the ride-out form. Unit tests for the credit and the hint; e2e `mapPicker.spec.ts` 4 of 4 with OpenFreeMap answered by the test (downloaded only when opened, the credit and its links, tap, drag, the hint, no location permission, no connection and Try again, touch targets). Found on the way: MapLibre's CSS makes the map's container `position: relative`, which collapsed it to no height; it is sized instead.
2. **Ride hub and posting** (was task 8). The Ride tab: Plan a ride (Short · Long; Random from M12), Record (M8), Progress (M8, M11), your upcoming ride-outs, Ride-outs near you. Posting: the prototype's form with preview, without its "My location" meeting point (D46); who-sees-it notice; "Ride again" (RK-135). Migration: `ride_outs.kind` (`short`, `long`), `returns_at` (the planned end, optional: "Back around 14:00" on a short ride, the same day; the return date on a long one, D18; riding mode uses it, D63), `leader_bike_id`, `ride_members.bike_id`. **Which bike today?** (RK-170) when posting or joining: the main bike is preselected, the choice is for that ride only and never changes the main bike; skipped with one bike. **Built 11 Dec 2026**, version 0.5.1 (so Settings › About shows which phones have the Ride tab): migration `*_ride_out_kinds.sql` (the columns above; `post_ride_out` and `request_to_join` take kind, planned end and bike as optional trailing arguments, `update_ride_out` the whole form; a short ride's end within 24 hours of its departure on the server, the same day on the phone; a long ride's return date sent as 23:00 that day, at most 15 days after departure; the bike must be the rider's own, none picked is the main bike; a deleted bike falls back to the main bike; cards and member lists show the ride's bike). The Ride tab: Plan a ride over Short (daily) · Long, your ride-outs (led, asked or joined, until 12 h after departure, cancelled ones marked) and "Ride again" (the last three you led, one per place); Ride-outs near you, Record and Progress stay Soon cards. The form at `/ride/new` (`?kind=long`, `?again=<id>`): kind, destination, meeting point (name, and the pin from the M5.1 picker), Today · Tomorrow or a date, time, Back around / Back on, pace, who sees it with the notice (name, photo and the ride's bike even for a private profile, D38; strangers ask), group size, learners, a note that warns against addresses, the bike for this ride, and the preview as riders see it before joining (no meeting place). Editing and cancelling come with the leader view (task 4). pgTAP `ride_out_kinds.test.sql` (47); unit tests for the form's checks, the API and the Ride tab; e2e `rideOuts.spec.ts` (posting short and long, the checks, "Which bike today?", Ride again, the limit of three) and the Ride screens in every language. Found on the way, fixed here: a sheet's own buttons held the sheet as it was before it opened, so the map picker's "Use this point" never closed it (only the inline style check page had been tested); the picker and "Which bike today?" now ask for the sheet themselves.
3. **Feed, ride page, joining** (was task 9): Ride-outs near you (friends' rides first, then within 50 km, by departure; the distance from a rounded position sent only for the query, never stored, D68); "≈ N km away"; pick an area on the map if location is denied (kept on the phone); before it ships, the check that the position is in no Supabase log (D68); join / request / leave / full; "Add friend" on the rider list; Share on an `everyone` ride sends its link (`/roadkin/?ride=<id>`) through the phone's share sheet. **Built 11 Dec 2026**, version 0.5.2, with the changes of 11 Dec (§10: D38, G, H, links): migration `*_ride_out_feed.sql` (the leader's and members' bikes on rides follow My bikes; `ride_out_members` says which riders are the reader's friends; `public_ride_out` names the leader only when findable by name and carries kind and planned end). The Ride tab's Ride-outs near you: Use my location or Pick an area on the map, both rounded to 0.01° before use; the picked area is kept on the phone with the rider's id and removed at sign-out; with location already allowed the feed opens on the phone's position without asking; friends' rides first and marked, "About N km away" (from the approximate area), each card opening its ride. A ride's page (`/ride/<id>`, `noindex`): the card with the note, Join (a friend's friends-only ride) or Ask to join after "Which bike today?", Withdraw and Leave (two taps), Full, Cancelled, Left and "You can't join this ride-out" for a declined rider; Riders (the leader, the joined riders the reader may see, "+N more riders"), each opening the rider's screen, with Add friend for those who aren't friends; Share this ride (share sheet or Copy link) on `everyone` rides. A shared link becomes the ride's page at start-up and is kept for the tab, so a visitor sees the link preview (first name or "A RoadKin rider", no meeting point), signs in and lands on the ride. The posting form says who sees the bike (My bikes) and its preview follows it. pgTAP `ride_out_feed.test.sql` (25: a non-member's distances from 81 positions and every radius are the same for two pins in one cell, standing on the pin finds nothing within 1 km, bikes and My bikes, the rider list, the preview's name, random ids); unit tests for the feed, the ride page, links and the area; e2e `rideOutFeed.spec.ts` (the rounded point only in the request body, never in an address or kept, a picked area kept rounded, a friend's far ride first, ask, withdraw, Add friend, join at once, full, links for a rider and for a visitor who then signs in, the preview in every language), the feed and a ride's page in every language, and the `/roadkin/` link in `pwa.spec.ts`. **D68's log check passed** the same day, before shipping: the rounded point was in the request body only, in no API log entry, not in the query statistics, and no Postgres setting logs request values (how it was checked: ARCHITECTURE.md, Ride-outs). Found on the way, fixed here: the guest screens' font test (21 screens in one test) ran past 30 s while the grown suite ran; marked slow like its signed-in twin.
4. **Leader and member views** (was task 10): accept or decline; meeting name and point plus a Directions link; "Plan changed" until "Got it"; who has confirmed; "Move meeting point" until 12 h after departure.
5. **Realtime** (was task 11): requests, joins, leaves, cancellations and meeting point changes arrive live with in-app toasts (push: M6). Then the live two-phone test.
6. **Cleanup and docs** (was task 13): nightly deletion job with pgTAP; ARCHITECTURE.md as built; note for the privacy policy (M13).
7. **Fonts: Unbounded and Onest** (D70; the project owner's design change of 11 Dec 2026, a reserve task, F4). Two self-hosted families replace five: Unbounded for headings and big numbers only, Onest for everything else, in every language, with tabular figures. **Built 11 Dec 2026**, version 0.5.3: `src/styles/fonts.css` declares each font's Latin, Latin Extended and Cyrillic files from its Fontsource package (the packages' own CSS would bring Vietnamese and more), with the packages' unicode-ranges; six files, 278 KB, all in the offline shell. Headings as written (Unbounded is wide; in capitals long Latvian and Russian words wouldn't fit), at 40, 28 and 19 px; the wordmark stays in capitals; the SOS pill, eyebrows and every former mono text (times, codes, @handles, counters) in Onest; tabular figures for km, times and counts, not in running text (a tabular 1 leaves a gap there). Found while it was reviewed: invite codes used 5 and S, 8 and B, 2 and Z, which look alike, more so in the font of the messaging app a code is shared in. Migration `*_kin_code_look_alikes.sql`: new codes (and link tokens and generated @handles) leave out S, B and Z, 28 characters; codes given out before keep working until they expire (7 days); a new code typed with S, B or Z for 5, 8 or 2 still opens, and a code that matches neither way counts as one failed try (pgTAP `kin_code_look_alikes.test.sql`). Russian's own font block is gone. `fonts.test.ts` (two families, three subsets, the packages' ranges, every character of every language offline); `expectUnboundedOnlyLarge` on every screen in every language; the label-fit e2e in EN, LV and RU at 390×844 and 375×667; About › Licences names the fonts. Screenshots of Home, the Ride tab and the Garage in EN, LV and RU went to the project owner before merging.
8. **Home: the main bike's whole photo** (found by the project owner, 13 Dec 2026; RK-163, a found task, F5). Home cropped the cover photo to a 16:7 banner, so a portrait photo showed mostly trees and the top of the bike. Now the card takes the photo's own shape up to `clamp(220px, 100dvh − 380px, 440px)` (287 px at 375×667, 440 px at 390×844; measured with a two-line greeting and a two-line "Next" in Latvian), so the whole card stays above the tab bar in every language; a taller photo shows whole with the same photo blurred on its sides; the bike is never cut off. The Garage keeps its square thumbnails. **Built 13 Dec 2026**, version 0.5.5: `HomeBikePhoto` and `useBikePhotoUrl` (shared with `BikeThumb`); e2e in `garage.spec.ts` (a portrait photo whole, with its fill, and the card above the tab bar in EN, LV and RU at 390×844 and 375×667; a landscape photo in its own shape). Found on the way, fixed before it shipped: the photo first sat in a grid cell that grew to the photo's own height, so it was still cropped; the test catches that (it fails with the old rule). **Done 13 Dec 2026**: merged (#13); on the phone (0.5.5 · 2fe3b89) Home shows the project owner's own photo whole. *13 Dec 2026:* its e2e test once measured the card under load before the photo's shape was applied (the box starts at 16:10 and takes the photo's shape when it has loaded), 21 px off; it now waits for that shape.
9. **Map picker: its buttons always on screen** (found by the project owner, 13 Dec 2026; a found task, F6). In the ride-out's Meeting point sheet, **Use this point** sat under the map, below the fold at 390×844, and was found only by scrolling. Now the picker's sheet is always as tall as a sheet goes (88 % of the screen), **Pin the middle of the map** (ghost) and **Use this point** (primary, disabled until there is a pin) sit at its bottom edge, and the map takes the space left (at least 140 px). Checked: "Show where I am" only moves the map, it never puts the pin down (the meeting point is a pin, never "my location"). **Built 13 Dec 2026**, version 0.5.7: the bottom sheet's `fill` option; e2e `mapPickerSheet.spec.ts` (both buttons inside the screen and uncovered, with the sheet unscrolled, in EN, LV and RU at 390×844 and 375×667; Use this point disabled until a tap places the pin; with location allowed, "Show where I am" leaves no pin). The test fails without the fix. **Done 13 Dec 2026**: merged (#17); on the phone (0.5.7) the Meeting point sheet shows both buttons without scrolling. The label stays "Use this point" (project owner).
10. **Small UI fixes, batch 1** (a found task, F7; collected since 13 Dec 2026, one task for the batch). Open; done when every item is:
    - **Home's bike photo is there at once** (project owner, 14 Dec 2026). Today the photo pops in after a moment: Home downloads it on every start and keeps it only in memory, and the card starts at 16:10 until the photo has loaded. Instead: the main bike's photo is kept on the phone under a stable key (its Storage path, which already names the upload, so a new photo is a new key; never an address), so Home shows it at once, offline too; a new photo replaces it, and signing out (also after deleting the account) clears it, like the main bike's type the phone keeps already (`mainBike.ts`). The photo's width and height are stored with it at upload (`bike_photos`, a migration; photos uploaded before get theirs the first time the owner's app shows them), so the card has the right shape from the first frame. First load or a new photo: the card's background as the placeholder (project owner, 14 Dec 2026), then the photo fades in. E2e: on a second visit the photo shows with no network request for it.
    - **Home's photo card mounted anew** (seen in e2e, 14 Dec 2026): right after Home opens the card is sometimes built again, and its photo jumps from 16:10 to its own shape for a moment. Probably the same cause as the item above; checked gone with it.
    - *The app's frame scrolled by code was in this batch until 14 Dec 2026; it is task 11 (SOS must be on every screen).*

    **Built 14 Dec 2026**, version 0.5.10, with migration `*_bike_photo_size.sql` (`bike_photos.width` and `height`, nullable; to be applied on the hosted project before merging). Home's card as last loaded (the main bike, its photos' paths and sizes, its service) is kept on the phone with the rider's id, and the cover photo's file in the browser's own cache under its Storage path, only the current one; Home draws both at once, offline too, then loads the card again. Wider than the item asked: without the card kept, the card itself waited for the network. Photos get their size at upload; older ones are measured once on the owner's Home and their size saved. Only a photo downloaded now fades in over the card's background. Signing out removes both. For the second item, the card's mounts were logged in 36 runs (every language, both sizes, 12 at once): one mount each time, so the remount seen once in CI didn't come back here; what did show on every visit was the loading card, then the photo at 16:10, then its shape. Both are gone: the card is kept, and its shape comes from the stored size, so even a remount can't make it jump. The photo tests now measure once, also before the photo is there, without the retry they had; with the stored size switched off, all 8 of them fail. Unit tests for the phone's copy and the photo; e2e: a second start shows the card and photo with the Garage's answers held and no request for the photo (fails without the phone's copy), the size sent at upload, an older photo's size saved, signing out clearing both.
11. **SOS never pushed off the screen** (a found task, F8; the project owner took it out of the batch on 14 Dec 2026: SOS must be on every screen). Seen once in e2e on Friends › Scan: the whole app frame sat 45 px up, the SOS pill and Back cut off at the top. `.app-shell` was `overflow: hidden`, which a finger can't scroll but code can: `focus()` and `scrollIntoView()` scroll every scrollable ancestor. What scrolled it, found with every frame scroll logged in 60 runs of the Friends tests: Playwright's click (when the target is covered during a screen's slide, it retries with other scroll positions) and the touch-target check's `scrollIntoView`; no app code. A rider's keyboard focus would do the same. **Built 14 Dec 2026**, version 0.5.8: the frame is `overflow: hidden` then `overflow: clip` (can't be scrolled at all; browsers without clip, iOS before 16, keep hidden) and `display: flow-root` (the layout hidden gave). E2e `expectSosOnScreen`: the pill whole inside the viewport as each screen or sheet opens and after every control has been focused and scrolled into view, on every screen (`screens.spec.ts`, signed out) and every signed-in state and sheet (`signedInScreens.spec.ts`, the SOS sheet and its confirm step, the map picker), in EN, LV and RU at 390×844 and 375×667. Without the fix 138 of those 162 tests fail, every one with the pill at y = −31.

Done when: two phones post, find and join each other's ride (short and long), each with their bike for today, and see the member list update live.

### M6. SOS, notifications and riding mode (RK-003, RK-087, RK-088, RK-089, RK-122, RK-123, RK-200, RK-201, RK-203, RK-206, RK-210…RK-212, RK-248; D9, D19, D21, D35, D51, D56, D63)
Safety comes before the game: SOS is promised on every screen. Helpers nearby (RK-104, RK-202, D20) come in R2.
1. **Own domain and email provider** (D9): Brevo or Resend on the free tier, auth emails moved over, Supabase's hourly email limit raised. SOS emails need it.
2. **Emergency contacts** (RK-089): up to 5 (name, phone, email, language); owner only; Settings › SOS and emergency, with "Tell them you added them". The form asks for an email as well as the phone, because in R1 only email reaches a contact automatically (D21).
3. **Web push and the inbox** (RK-206, RK-122, RK-123, RK-212): our own VAPID key pair (function secret), `push_subscriptions`, Edge Function `notify`; permission asked when it first matters. Settings › Notifications grouped as in the sketch (Safety, Social, Quest and progress, Garage and Pitstop, While riding). **While riding: only safety alerts**, on by default (riding mode, task 4); everything else waits in the inbox behind the Home bell. First uses: friend requests, ride-out requests and plan changes.
4. **Riding mode** (RK-123, RK-248; D63). "Riding" no longer has to mean a recording, so the rule works before M8, in a stage 1 without Record, and if the bike test fails.
   - **Start ride**: the big round button on the Ride tab (the centre Ride button opens the tab; the button on it is one more tap) turns riding mode on. From M8 the same tap also starts recording. The tab bar button itself only opens the tab: a tap meant to read the ride-outs must never start a ride.
   - **Ride-outs**: the leader and every joined rider are in riding mode automatically from the departure time to the planned end (`returns_at`; without one, until the limits below). Joining says so ("From 10:00 you'll be in riding mode until 14:00"). A cancelled ride, or one the rider has left, starts nothing.
   - **Ends** at midnight or after 10 hours, whichever comes first, or when the rider taps End ride. A rider who ends an automatic one isn't put back into it for that ride.
   - **While it is on**: only safety alerts push (help requests, SOS answers); the SOS pill is larger, in the same place, with the same 2-second hold (DESIGN.md §4); the Ride button has a cyan ring. **Pushes are held on the server**, so the rule holds with the app closed. At the end, one summary push in the rider's language: "12 messages while you rode" (plus "and 2 other notifications" when there are some). The held notifications themselves wait in the inbox; messages wait in their chats. **The "A new version of RoadKin is ready" card waits too** (it is a banner, not a safety alert): the app keeps looking for updates, but the card shows only once riding mode has ended, and the app never reloads by itself.
   - Riding mode is the rider's own business: nobody else is ever shown that a rider is riding (D44).
   - **From M8, a running recording keeps riding mode on** for as long as it runs (D64); midnight and 10 hours limit riding mode only when nothing is recording.
   - Database: `riding_sessions` (owner only), `start_riding`, `end_riding`, `private.is_riding(rider)` used by `notify`, and a job every minute that starts ride-out sessions and sends the summaries. pgTAP for the windows, the limits, a cancelled ride and a rider who left.
5. **SOS with categories** (RK-200, RK-088, RK-210, RK-211): the sketch's sheet: 1 Where (position, accuracy, Plus Code, Copy), 2 What happened (Accident · Breakdown · Out of fuel · Other), 3 Request help. Accident, or Other with "Someone is hurt", shows **Call 112** first and large; breakdown and out of fuel use help wording, never "emergency". Call 112 is visible in every state. **Who receives my SOS** (Settings › SOS and emergency: emergency contacts, friends; both on by default, D19; "riders nearby" joins in R2); the sheet shows who will get it before sending. **Medical info** (blood type, notes) is kept on this phone only and shown in the sheet under "For whoever helps you", next to a guide to the phone's own Medical ID (D35). `sos_events`, `sos_recipients` (who was alerted and how they answered).
6. **Dispatch** (RK-087, RK-201, RK-203): Edge Function `sos-dispatch` per D19: friends (push and in-app) and emergency contacts (email; "Text my contacts" opens the phone's own SMS app with the message and a map link, D21). Friends who answer appear live as text ("I'm coming", ETA), never as a moving dot (D44); "I'm OK" ends it for everyone. Block from the help screen; Report joins it in M7. Intro slide 3 switches to "Never ride alone" (`intro.ridePrepared`).

Done when: on two phones a breakdown request reaches a friend as a help request; an accident shows Call 112 first; emergency contacts get an email; switching a group off in "Who receives my SOS" leaves it out; the medical info shows in the sheet and exists nowhere on the server; "I'm OK" ends it for everyone. A friend request sent to a rider in riding mode doesn't push until the end, then comes as part of the summary, also with the app closed; a ride-out puts its joined riders into riding mode at its departure time; riding mode ends by itself at midnight.

### M7. Groups and chat (RK-204, RK-205, RK-105, RK-106 Report, RK-108, RK-190, RK-222…RK-225, RK-239, RK-247; D24, D42, D53, D54, D55)
New in R1. The tools that keep it safe come first (tasks 1–5), then groups, then chat. It comes after M6 because messages need push and its "only safety alerts while riding" rule.

**Rules for groups (D53, refined by D71):**
- **Riders create their own groups**, and choose how others get in. **Three join modes**: **Anyone can join** (listed in Find a group; a rider joins at once, with an account at least 7 days old and a photo), **Ask to join** (listed; an owner or admin approves; the default) and **Invite only** (never listed; only an invite gets you in). A listed group shows its name, description, photo, region and member count. Who is in a group is shown to members only.
- **Making a group more open** (Invite only → Ask to join or Anyone can join, Ask to join → Anyone can join): every member gets an inbox notice, which waits during riding mode like everything else, and the change takes effect **24 hours later**, so members who didn't agree to strangers seeing them can leave first. **A rider who joins while such a change waits is told too** (by joining, by an accepted request or by accepting an invite): the join or invite screen shows the waiting change and its date ("This group becomes open to anyone on {date}"), and they get the same inbox notice when they join. Making it **less open applies at once** and cancels a change still waiting; a second change to a more open mode starts the 24 hours again.
- **Find a group**: by name, and by a region from a fixed list (Rīga, Kurzeme, Zemgale, Vidzeme, Latgale, all of Latvia), never by a location. Signed-in riders only. A group whose owner blocked you is never listed.
- **Name, description and photo**: name 3–40 characters, description up to 280, an optional photo re-encoded on the phone (no EXIF or GPS) and kept in its uploader's folder, so it goes with their account; the group then shows its initial.
- **Before joining** the app says that members see each other's name, photo and @handle, even with a private profile.
- **Roles**: an owner and up to 5 group admins. They approve and decline requests, invite, **remove** members, **ban** them (a banned rider can't ask again and isn't told) and delete messages. Members may invite their own friends to a listed group (Anyone can join, Ask to join).
- **Leave** at any time, in one tap and a confirm; nobody is told. The owner hands the group over first, or it passes to the longest-serving admin, else member. The last one out deletes it.
- **Block** works inside a group too: the two never see each other's messages or group rides, and the blocked rider doesn't see the blocker in the member list. A group whose owner blocked you doesn't exist for you.
- **Report** a group, a group ride, a member or a message, from its own screen; a group with reasons for its name, description or photo. Moderators can reset a group's name, description or photo, or close it, with a reason the owner can ask to have reviewed (RK-225).
- **Limits**: own up to 3 groups, be in up to 20; up to 100 members a group; 20 invites and 10 requests to join in 24 hours, and join at most 5 groups a day where anyone can join; to make a group listed (Ask to join or Anyone can join), an account at least 7 days old with a photo. A declined request stays "Requested" for 30 days, as with friends.

**Group rides**: a ride-out posted for a group is seen by its members only, who join at once, like friends on a friends' ride. The exact meeting point is still only for the leader and joined riders. Leaving a group, or being removed, also takes you off its upcoming rides; if you lead one, it is cancelled.

**Rules for chat (D54):**
- Group chat, and **direct messages only between friends** (both accepted). **Any rider can turn direct messages off** (Settings › Privacy › Direct messages, on by default): friends then can't write to them, nor they to friends; old messages stay readable, and group chats, SOS and help requests aren't affected. Text only, up to 1 000 characters; no photos, files or tappable links in R1.
- New members see messages from the moment they joined. No "online", "typing", "last seen" or read receipts.
- Delete your own messages; group admins delete any in their group; mute a chat; report a message.
- Removing or blocking a friend makes the chat disappear for both, the same way, so a block can't be told from a removal.
- Limits: 10 messages a minute, 300 a day. Messages are kept 12 months (D33) and go with the sender's account.
- Notifications say who wrote and where, never the text, at most once in 10 minutes per chat. During riding mode the server holds them, and at the end the rider gets one summary ("12 messages while you rode", D63).

Tasks (14; broken down on 8 Dec 2026, when the first estimate of 7 proved too low; task 9 added on 13 Dec 2026 with D71):

*Staff accounts*

1. **Staff and MFA: database** (RK-190): `private.staff` (admin, moderator), granted only by SQL on the dashboard, never in a migration (the repo is public); `private.is_admin()` and `private.is_moderator()`, which also require MFA (TOTP, `aal2`); `admin_audit_log` written by triggers; the tester list. pgTAP with a rider, a moderator and an admin, each with and without MFA.
2. **Staff sign-in and the admin area: app** (RK-190): `/admin` as a separate, lazy-loaded part of the app (its route guard is a convenience; RLS decides); setting up and entering the TOTP code; the audit log screen. `profiles.role` is dropped once nothing reads it. The two moderators (D55) set up their codes.

*Reporting*

3. **Report** (RK-106 Report, RK-223, RK-239): `reports` and its functions; the report sheet (reason chips, optional note) on a rider, a ride-out and a help request; "I'm 16 or older" at sign-up, asked once of existing riders. pgTAP and e2e.

*Moderation*

4. **Moderation: database** (RK-108, RK-225): suspensions (1, 7 or 30 days, or for good) and `private.may_post` in **every** function that reaches another rider, the built ones included (friend requests, invites, ride-outs, joining); `moderate()`; the inbox entry that tells the rider what was done, why and how to ask for a review. **A suspended rider can't post, ask or write, but SOS always works.** pgTAP for each function.
5. **Moderation: app** (RK-108, RK-225): the report queue in `/admin` with its evidence and actions, a push to moderators for a new report, the suspended rider's card. Live test: a report, a suspension, SOS during it.

*Groups*

6. **Groups: database** (RK-204, RK-222, RK-224): `groups`, `group_members`; functions to create, edit, find, invite, ask, join, answer, leave, remove, ban and hand over; the three join modes (D71), a change to a more open one kept with the time it takes effect, 24 hours on (`groups.join_mode`, `pending_join_mode`, `pending_from`), read as the group's mode once due, so no job has to run on time; group members in the profile read rule; blocks; the limits above; account deletion hands a group over. pgTAP for every rule, and races for the last place and the last owner, and **for the delayed change**: making a group more open notifies every member (one inbox entry each, held during riding mode) and changes nothing for 24 hours (the group is neither listed nor joinable in the new mode, and a stranger's join or request is refused as before); after 24 hours it is; a rider who joins while the change waits (by joining, by an accepted request or by accepting an invite) gets the same inbox notice when they join, and the group as they see it before joining (`find_groups`, the invite) carries the waiting mode and when it applies; making it less open applies at once and cancels a change still waiting; a member who leaves meanwhile gets no further notice.
7. **Groups: app for members** (RK-204, RK-224): Home › Groups with My groups, Invitations and Find a group (by name and region, D71); Create a group with its join mode; the group's page; join, ask, leave; the notice that a group is becoming more open, with when and Leave; the join and invite screens show a change still waiting ("This group becomes open to anyone on {date}"); report a group.
8. **Groups: app for owners and admins** (RK-222): requests, inviting friends, removing, banning, group admins, handing over, changing the join mode (a more open one says members are told and it applies in 24 hours); live updates and notifications.
9. **Groups: name, description and photo** (RK-204, RK-223, RK-225; D71): editing them; the photo picked, re-encoded on the phone and stored in the uploader's folder, falling back to the group's initial; Report group with reasons for its name, description or photo; moderators reset any of them in `/admin`, with a reason the owner can ask to have reviewed. pgTAP (who may change them; a reset writes the audit log) and e2e.

*Group rides*

10. **Group rides: database and app** (RK-204): `ride_outs.group_id` and the visibility `group`; "For a group" in the posting form; on the group's page and in Ride-outs near you for members; leaving or being removed ends them; push to members. pgTAP: a former member and a blocked member see nothing.

*Chat*

11. **Group chat: database** (RK-205): `conversations`, `messages`, `conversation_reads`; read rules (members, since joining, never across a block); limits; deleting; reporting a message with the five before it (**staff can read no other chat**); the 12-month job; live updates as an empty private broadcast and a fresh read, as for Friends (no message text in Realtime). pgTAP for who reads what and who is told.
12. **Group chat: app** (RK-205, RK-223): Home › Chat with unread counts, the chat screen, delete, mute, report; notifications without the text, held back during riding mode and counted in its summary.
13. **Direct messages: database and app** (RK-105, RK-247): between friends only; **Settings › Privacy › Direct messages** turns them off; Message on a friend's screen; what happens when a friend is removed, blocked or turns them off. pgTAP: a stranger, a former friend, a blocked rider and a rider with messages off can't be written to, whatever the app sends.

*Release gate*

14. **Live test and hardening**: three accounts on real phones go through everything in "Done when" below and try to get around it; what they find is fixed. Until M13 task 3 groups and chat open only for accounts on the **tester list**, because the app is public and anyone can sign up (D55).

Safe places to stop: after task 5 (reports and moderation work for what is already built), after task 9 (groups and group rides, without chat).

Done when: a rider creates a group; a friend joins by invite and a stranger asks and is approved; a group ride shows for members only; a chat arrives live on two phones; a reported message reaches a moderator signed in with MFA, who suspends the sender, and the sender still reaches SOS; a blocked rider's messages are hidden; nobody but a friend can send a direct message, and nobody at all to a rider who turned them off; a removed member loses the group, its chat and its rides at once.

### M8. Record, progress and service reminders (RK-109, RK-110, RK-172, RK-174, RK-168, RK-169, RK-207, RK-208, RK-213, RK-227, RK-228, RK-245; D22, D23, D38, D47, D50)
1. **Recording test without the bike** (by 31 December 2026, or for the iPhone by 15 January 2027 if none is found by then; the first half of D22, it decides whether M8 is built). The real bike test is M13 task 6.
   - **In a car**: a test page records GPS with a screen wake lock on an installed iPhone app and an Android phone in a holder, on two drives of 30–60 min each, started and stopped while parked. The driver never touches a phone while the car moves. *The two drives do different jobs (decided 13 Dec 2026):*
     - **Drive 1, accuracy:** the screen stays on the whole way; mobile data is turned off for 10 minutes (GPS needs no network, so no gap is expected) and there is one 10-minute stop. Checks 1 and 2 are judged on this drive: no gap over a minute with the page in front, and the distance within 5 % of the reference app. On the iPhone it runs in the installed app (from the home screen), and checks that the screen stays on there, not only in Safari.
     - **Drive 2, interruptions:** the screen locks, a call comes in, another app opens. A passenger does them, or the project owner does them while stopped, never while driving; the test steps say which, and when. Check 1 (gaps only while the page was hidden), Check 3 (the page noted each stop) and the signals are judged. The distance is compared with the reference but isn't pass/fail: the report's "Across gaps, as straight lines" line shows what the gaps cost.
     - **Drive 1 postponed** by the project owner on 13 Dec 2026, **not done**: no run was kept (the test phone's run was stopped and discarded). Checks 1 and 2 stay open, and the December deadline stands; the project owner says when it happens.
     - **Tracks:** the test page's report has no positions, and its track stays on the phone until Clear. Tracks from both drives, the reference app's too, never go into the repo; any track handed over has its first and last kilometre cut off first (CLAUDE.md). **The reference app runs on a third phone**, never on the two test phones, so it can't keep their GPS awake for RoadKin. The page's report has times, gaps and distances only, no positions: the track stays on the phone and is deleted with Clear.
   - **Test devices** (10 Dec 2026): **one Android phone** with the installed app, the project owner's. **No iPhone yet**: borrowing one is a dated item (§3, by 20 December). The iPhone's owner can do the two parked trials alone (2 minutes, then 12 minutes with the phone locked for 5 in the middle; Settings › About, five taps on the version, Start, Stop, Copy report) and can be the passenger on the drive. The reference app needs a phone of its own, never a test phone. **If there is no iPhone by 31 December**: the Android drives are done in December and the iPhone drive by 15 January 2027 (§10, Open risks).
   - **With recorded GPS tracks**: GPX files of past rides, **each only with the OK of the rider who rode it**, replayed through the distance, jump and auto-pause code, to see motorcycle riding (bends, stops, ferries, forest) in December. A file can't show what a locked phone does, so it adds to the drives and doesn't replace them. The files show where people live: **the rider cuts the first and last kilometre off before handing a file over, and no file ever goes into the repo**. They go to a folder outside the repo on the project owner's computer, are replayed there by `npm run replay-gpx -- <folder>`, which prints totals only, and the project owner deletes the folder after the test; automated tests use made-up tracks.
   - **The "still recording" signal with the phone locked** (D64). On both drives the test page also sends what riding mode will rely on: every 5 minutes a small request to the Supabase API (no table or data needed), noting the phone's time and whether it arrived. After the drive the page lists the signals with the screen on, with the phone locked, with another app in front and with no network. Expected: a locked phone pauses the page, so the signals stop. *Decided 10 Dec 2026, before the test (D67): riding mode then runs to its normal limits (midnight or 10 hours), never ending 15 minutes after the last signal; past those limits, 30 minutes without a signal ends it.* The test shows how often that happens, and how long the gaps without network are, which may change the 30.
   - If it fails: Record waits for Native and service estimates use the odometer only (D22; §3, What needs recording).
   - **Test page built 10 Dec 2026** (version 0.5.0), first of M5 on the project owner's go-ahead. Settings › About, five taps on the version, opens it: English only, a tool for the team like the style check page, linked from nowhere. It records with the screen kept on (Screen Wake Lock), notes each time the page is hidden, the network drops, the screen lock is lost or the page is opened again after it was left, closed or reloaded (then Resume), sends the signal every 5 minutes, and reports times, gaps and distances with the three checks; Copy report, and Clear deletes the track from the phone. Supabase doesn't let a browser read an answer's `Date` header, so each signal notes the phone's time and whether an answer came (a 200 from `/auth/v1/health`). `npm run replay-gpx -- <folder>` runs GPX files through the same distance, jump and auto-pause code (`src/features/recording/track.ts`) and prints totals only. Unit tests on made-up tracks (`track`, `report`, `gpx`); e2e `recordingTest.spec.ts` with an emulated GPS and clock (five taps, start, a reload and Resume, the signal, the report without a coordinate, Clear). Closes once both drives and the GPX replay are done and their results are here. *13 Dec 2026, version 0.5.4:* the report also says "Across gaps, as straight lines: N km", the part of the distance counted as straight lines across gaps (`acrossGapsM` in `track.ts`), so drive 2 shows what its gaps cost. *13 Dec 2026, version 0.5.6, before drive 2:* while a run is open (recording, or waiting for Resume after a reload), the page holds back "A new version of RoadKin is ready", so nobody reloads in the middle of a drive; it shows once the run is stopped or cleared (`src/pwa/updateHold.ts`, which riding mode and Record will use too; unit tests). *13 Dec 2026, before drive 2: the e2e test's signal check was flaky* (it failed once in a full local run under load, then passed alone). The cause was the test, not the page: it jumped the fake clock 5 min 15 s in one go, and the signal's 20 s time-out runs on the same fake clock, which gives the page only a moment between timers, so the time-out could fire while the request was still on its way through the test's route. On a phone those 20 s are real. The test now stops the clock just past the check that sends the signal; with the answer held back by 300 ms or 3 s, the old test failed every time and the new one passes.
   - **Parked trials on Android** (10 Dec 2026, the installed app, 0.5.0 · 969aeca), all passed. After a 17-second setup run: **2 minutes**, 17 readings and no gap; 20 m of drift between readings counted as 0.00 km, and auto-pause listed the stop. **12 minutes with the phone locked for 5 in the middle**: no readings while it was locked (a 5 min 16 s gap, marked "page hidden", so Check 1 still passes); readings were back within a second of unlocking, and the screen was kept on again. The signal due while it was locked went only once the phone was unlocked, 1 min 18 s late, and was answered: on Android a locked phone stops both GPS and the signal, as D67 expects. Readings came about every 8 s in the first trial and every 1.2 s in the second, both far under the 1-minute limit. A call, another app, no network and moving are left for the drives; the iPhone does the same two trials once it is borrowed.
2. **Rides: database.** `rides`; `finish_ride(ride, track)` computes the distance with PostGIS from the uploaded track (drops jumps, flags what is implausible), keeps the track 30 days for the owner only (D23), then only totals. pgTAP.
3. **Record: app** (RK-172, RK-213): Start ride (M6 task 4) now also records, if the rider chooses **Record this ride** rather than **Just ride** (D69: the screen stays on; the one-time card and, on Android, "Not charging"); "Which bike today?" (the main bike preselected, never changed); distance and time (no speed shown, no top speed stored); **one large Stop, a 2-second hold, and nothing else to tap while moving** (D69; no Pause button, auto-pause handles stops), then Save or Discard while stopped. A Reload would end the page and with it the recording, so **the "new version" card waits until the ride is saved or discarded** (as in riding mode, M6 task 4). **Stop and SOS, both 2-second holds, sit at opposite ends of the screen and look nothing alike** (SOS the red pill at the top right, Stop a full-width bar at the bottom, never red, at least 400 px apart at 390×844), and a hold counts only on the control where it started, so a gloved hold on Stop can't send an SOS (DESIGN.md, Ride; e2e measures the gap and checks both holds); saved on the phone if the network drops and uploaded later; ride history and ride page (RK-109, RK-110); the Progress card: km this month and this season (RK-174). **A recording always stops by itself** after 30 minutes without moving (staying within 200 m), or 60 if the rider chooses, and at the latest 24 hours after it started. Two minutes before, a "Still riding?" banner with a sound offers Keep recording. **A recording that stops by itself is saved, never lost or discarded silently** (decided 13 Dec 2026): it ends at the last movement, shows in the ride history as "Stopped by itself", and a toast or inbox row says so; the rider can discard it from the ride page. There is no "stop manually only": with D64 a forgotten recording would keep riding mode on. While recording, the app tells the server every 5 minutes that it still is (the call carries nothing else, no position); when the calls stop because the phone locked, died or the app closed, riding mode runs to its normal limits and never ends sooner than them; if those have already passed, it ends 30 minutes after the last call (D67). Settings › Ride and recording: auto-pause when stopped (on), stop recording (after 30 or 60 minutes without moving), and the one-time card's text; no "keep screen on" switch, since a recording always keeps it on (D69). Battery saving: R2 (RK-242).
4. **Service reminders** (RK-168, RK-169): estimated km per bike = latest odometer reading + km recorded on it since; each service item says how many km or days are left, "soon" within 500 km or 30 days; Done sets it back; the Garage card and the Garage show the next one; an odometer check after 30 days or 1 000 km since the last reading, and in "Which bike today?"; a push once something is due.
5. **Ride privacy** (RK-207, RK-208): Settings › Privacy › My rides (only me, the default, or friends; D38). Friends see date, km, bike and the route while it is kept; not the riding time, which with the km gives the average speed (D50). **Hide ride start and end near home** (on by default): everyone but the rider sees each route without its first and last 500 m, so no home address is ever asked for or stored. pgTAP: a friend gets the shortened track, a stranger nothing.
6. **Rings and year calendar** (RK-227, RK-228; D47): Progress with two rings, distance and ride days, for this week (or month or year) against goals the rider sets; a daily km goal only if the rider turns it on. A full ring stays full: nothing for going past it, and no points, badges or reminders. **A missed week is never a failure**: a past week shows the km ridden, never "missed", a broken ring or red. **Off-season pause** (RK-245): the rider turns it on, with an end date or without; the rings then say "Paused" and have no goals, and km still count in the calendar. Pauses are remembered, so the weekly streaks of R2 (RK-246) can respect them. The year calendar shows every day with its km; tapping a day lists its rides. Only the rider sees it. `ride_goals`, `goal_pauses`, `my_ride_days`.

Done when: a recorded ride on a real phone adds its km to the bike, the rings and the calendar; a recording left running in a parked car stops after 30 minutes, and riding mode ends with it; the Garage card says "Service in about N km", and confirming the odometer corrects the estimate; a friend sees the ride without its first and last 500 m.

### M9. Partners and quest content (RK-139, RK-144, RK-187, RK-189, RK-175, RK-178, RK-179; D25)
1. **Partners** (RK-189): `partners` in the eight Services categories, `partner_locations`; logos in a public bucket; admin list and form (category, name, EN/LV/RU description, contacts, languages, locations on the map, opening hours, published).
2. **Quests: database** (RK-175, RK-178, RK-179): `quest_themes`, `quests` (thematic or partner, route line, points, difficulty, beginner-friendly, cover, EN/LV/RU texts, draft / published / archived), `quest_checkpoints` (order, point, radius up to 200 m, photo rule, hint). Riders read published ones; admins everything. pgTAP: a rider's direct writes are refused.
3. **Quests: admin editor** (RK-187): route from a GPX file (from any route planner) or clicked on the map; checkpoints on the map; photo rule per checkpoint; points; preview; publish; the audit log per quest. The route library reuses it (M12).
4. **Quest tab**: Take quest (Thematic · Partners), list with distance from you, detail (route and checkpoints on the map, distance to each, photo rules, points, beginner tag), Start quest. Create own quest shows "coming" (R2, D34).

Done when: an admin with MFA publishes a 3-checkpoint quest from a GPX; riders see it on the Quest tab; the same write without MFA or by a rider is refused (pgTAP); the audit log shows who changed what.

### M10. Quest play, points and levels (RK-140, RK-142, RK-145, RK-149, RK-176, RK-177, RK-180, RK-181, RK-191, RK-229; D26, D27, D28, D29, D49)
1. **Check-in: database**: `quest_runs`, `checkins`, private bucket `checkin-photos`; `start_checkin` checks 200 m and accuracy ≤ 50 m on the server, and plausibility (§9 of ARCHITECTURE.md); it stores the distance and accuracy, not the position; then a 10-minute slot for the photo; `finish_checkin` needs the photo. Limits on tries. pgTAP: outside 200 m, poor accuracy, no photo, late photo, someone else's run, a second check-in.
2. **Check-in: app** (RK-176, RK-145, RK-140): the in-app camera (live viewfinder; no gallery, no file picker) with the photo rule on screen; the photo re-encoded on the phone (no EXIF or GPS); the GPS fix and its accuracy; plain messages ("You're 340 m away"); carry on another day.
3. **Points and levels** (RK-180, RK-181, RK-229): `points_ledger`, append-only; a completed quest writes its points once per rider; daily cap; `my_points()`; Progress and Awards (balance, history, level); the points rules page (D27). Levels follow D29 and §6.
4. **Completion card** (RK-177, RK-142): made on the phone from the rider's check-in photos (story 1080×1920, post 1080×1350): quest name, date, checkpoints, points; no coordinates; Share (system sheet with the image) and Download.
5. **Check-in review** (RK-191): implausible travel and repeated failed tries flag the check-in; a flagged quest's points wait for review; the admin queue approves or rejects (a reversal row, with the reason shown to the rider). The automatic duplicate-photo check comes in R3 (RK-243).

Done when: on a real ride a rider completes a 3-checkpoint quest with photos, gets the points once, and shares the card; a check-in 300 m away or without a photo can't earn points.

### M11. Badges and challenges (RK-151, RK-152, RK-153, RK-146, RK-182, RK-186, RK-188, RK-230, RK-150; D45, D60)
1. **Badges and limited editions** (RK-182, RK-188, RK-230): admin-managed catalogue (distance, quests, themes, community, garage, season), `rider_badges`, awarded after rides and quests (once each), badge points into the ledger; the Awards grid and a "New badge" moment. A **limited edition** is a badge with a start and an end date at least 7 days apart (First Ride of Spring, Midsummer week, Baltic Way week, Season Closer). Never for speed, km in one day, riding at night, daily streaks or answering an SOS.
2. **Friend challenges** (RK-151, RK-152, RK-153): challenge friends to a quest with a deadline (1–30 days); accept or decline; progress list (checkpoints done, no ranking by time); the same bonus for everyone who finishes in time (capped a week); push invites; Quest › Challenges. "Ride it together" posts a ride-out for the quest (RK-146).
3. **Official and monthly challenges** (RK-186): the admin sets a goal (quests in a theme, number of quests or checkpoints, recorded km over at least 7 days), a period, points and optionally a limited-edition badge; one themed challenge a month; riders join and see progress on Quest and Ride. It may name a partner as host; prizes come in R3 (D45).

Done when: two riders accept a friend challenge, both finish on different days and both get the bonus; the 1 000 km badge appears after recorded rides; a limited-edition badge can't be earned the day after it ends.

### M12. Pitstop, routes and map (RK-192…RK-194, RK-237, RK-044, RK-045, RK-051, RK-130, RK-134, RK-076, RK-196, RK-197, RK-005, RK-071; D30, D31, D32, D57, D58, D61)
1. **Places from OpenStreetMap** (RK-076, D58): our own extract. A GitHub Actions job, started by hand, downloads the OpenStreetMap data file for Latvia, keeps fuel stations, viewpoints, places to eat and stay, motorcycle shops, repair and rental, and writes one file per kind that is served with the app and loaded only when needed. **The app never calls public Overpass servers**, and neither does the job. "© OpenStreetMap contributors", with its link, wherever these places show, on the map and in lists.
2. **Pitstop** (RK-192…RK-194, RK-237): **Services** (Places to eat, Places to stay, Moto schools, Instructors, Shops, Rent, Service, Bike evacuation) and a partner page (call, website, Directions, opening hours, its quests). **A category without partners shows OpenStreetMap places, nearest first and marked as such; with neither, it is hidden.** So no category holds up the launch; moto schools, instructors and bike evacuation probably start hidden until a partner joins. Bike evacuation shows the phone number first; the breakdown help request lists it with the nearest bike service (RK-005) where there is one. **Top**: Routes (most saved in 30 days, once task 4 ships), Bikers (friends who completed quests this month, only those who let you see their progress; D61) and Quests (most completed in 30 days). Readable signed out (D32).
3. **Route library: database and admin** (RK-051, RK-130): `routes` (EN/LV/RU title and summary, line, km, kind: coast, twisties, forest, castles, abroad; surface; learner-friendly; cover; the quest on it, if any), `saved_routes`; the quest editor makes routes too. pgTAP.
4. **Route library: app** (RK-044, RK-045, RK-134): list with filters, the route's page (map, km, surface, learner tag) with **Ride it** (Directions to the start, then Record with the route on the map; GPX download), **Save**, **Post as a ride-out**, Share and, where it has a quest, **Challenge friends**. Home › Saved routes. Ride › **Random**: a distance band gives a random route you haven't saved or ridden.
5. **Map tab** (RK-076): full-screen map, my position, the layer sheet (road reports, garages, food, fuel, views, quest checkpoints) and filters; a partner, place or checkpoint opens its page. No Riders or Radar layer (D30, D44).
6. **Rider reports** (RK-196, RK-197, RK-071): + Accident, + Observation (gravel, roadworks, oil, animals, pothole, water, obstacle, broken-down vehicle, poor visibility); no free text or photos in R1; expiry per type; Still there / Gone; the reporter is never shown; limits; an accident report says "Someone hurt? Call 112". No radar (D30). Alerts while riding: R2 (RK-215).

Done when: a rider finds a bike service and calls it, sees no empty category in Pitstop, saves a coast route and posts it as a ride-out, gets a random route 40–80 km long, sees fuel stations on the map, and reports gravel that a second phone sees and marks gone.

### M13. Beta
1. **Content**: 15–20 quests in Latvia (at least 3 themes, 2 partner quests), 10–15 routes, partners with their consent where we can get them (a category may launch with OpenStreetMap places or hidden, D58), the badge catalogue with the first limited editions, the monthly challenges for May and June 2027.
2. **Privacy policy and terms**, with a legal check; 16+ in the terms (Latvia's age of digital consent is 13). The policy says what stays after an account is deleted: Supabase's own logs and backups, until they expire (ARCHITECTURE.md §6). Supabase's API logs keep each request's IP address, the city and country derived from it, the ISP, the user agent and the user id, for 1 day on the free plan and 7 days on Pro (the plan from the beta, D8). An email sign-up never confirmed and never signed in is deleted, with its empty profile, 7 days after the latest sign-up; signing up again later starts a new account. Ride-outs: the rider's location is never stored, only the meeting point the leader picks; non-members see a 2 km area; ride-outs are deleted 30 days after departure or cancellation; invites expire after 7 days. Friends: who can find a rider ("Who can find me", asked once, default: full @handle, link or QR only); requests kept 30 days; blocks kept until unblocked or the account is deleted; no phone contacts are read. **Groups and chat**: who sees what; messages kept 12 months, or until deleted; moderators read only reported messages; how to report, what a suspension means, how to ask for a review. Also: bikes and their photos; recorded tracks (30 days, then totals; friends see them only if the rider chooses, without the first and last 500 m); check-in photos (who sees them, kept until deleted); points (terms, D27); SOS events (30 days); emergency contacts' details (given by the rider, used only for SOS); medical info (stays on the rider's phone, never reaches RoadKin); the notifications inbox (30 days); support emails; the admin audit log; reports.
3. **Open groups and chat** (D55): the two moderators signed in with MFA, the report queue tried out, the terms live; then the tester list is lifted for the beta riders.
4. **Help and support** as in the second sketch (RK-131, RK-132, RK-214): FAQ (short articles in EN/LV/RU); Contact support and Report a problem open an email with the app version filled in (errors in the base map link to OpenStreetMap's own reporting); the box "Emergency? Don't use these. Press SOS or call 112." The AI assistant waits (D36). About: Terms of use and Privacy policy pages. Accessibility pass, error and empty states.
5. Supabase Pro (D8) and a storage check (photos).
6. **Real bike test of recording** (the second half of D22): on the first dry roads, late March to 10 April 2027, before Record opens to testers. Two different motorcycles, an iPhone and an Android phone on the handlebar, two rides of 60–90 min each with a fuel stop. Checks what a car can't: vibration (gaps, jumpy distance, and the phone itself: Apple warns that strong engine vibration can harm an iPhone's camera, so a damped mount), gloves, sun and rain on the screen, heat, battery with and without charging, calls through an intercom. Handled only while stopped. If it fails, the beta opens without recording and what depends on it, which waits for Native (§3, What needs recording).
   - *Added 13 Dec 2026 (D69, recording only with the screen on):* the two rides are **one of at least 2 hours in sun**, the phone on the handlebar, recording with the screen on, on USB power, and **one on battery only**, at least 1 hour, to measure the drain. On Android the test page also notes the battery level and whether it is charging every 5 minutes; on the iPhone the rider reads the level at each stop (a phone that stops charging when hot shows "not charging" while plugged in). Notes with times: heat warnings, the screen dimming, charging paused, the browser or GPS closed by the phone, a shutdown, and the air temperature at the start and the end. **Passes when** there is no gap over a minute with the page in front for the 2 hours and no stop from heat; whether USB power keeps up is noted, and if it doesn't, the Record text asks for a stronger charger. **If heat stops a phone**, R1 warns about hot days before Start, and long rides with Record wait for Native. Late March to 10 April is rarely hot in Latvia, so **one more 2-hour sun check in June**, during the beta, which doesn't hold the beta up. **The battery-only ride's decision rule** (13 Dec 2026): the drain is the battery % at the start minus at the end, divided by the hours, at least an hour recording with the screen as bright as daylight needs; the worse of the two phones decides. **At most 15 % an hour** (a 4-hour day ride from full then leaves 40 % for SOS, calls and the way home): the one-time card adds "For rides over 3 hours, use USB power." **Above 15 % an hour**: the card says "Use USB power for every recorded ride: with the screen on, recording can use N % of the battery an hour or more", N the measured figure (riders' phones and spring temperatures vary), and on Android the "Not charging" line also suggests Just ride.
7. Invite 20–50 testers (or stage 1's 10–15, §3); feedback in GitHub Issues.

### Later (not scheduled)
- Export my data (RK-028, Could): a JSON download of everything RoadKin holds about the rider. It can reuse the "every file of a rider" list from account deletion.

## 5. Later releases (outline)
- **R2 Community**: own quests (D34); riders' own routes, route challenges and Top bikers (opt-in) (RK-233, RK-234, RK-195); trends, the theme of the day and weekly streaks (RK-231, RK-232, RK-246); weather with the riding window, and official road conditions on the map (RK-236, RK-199, D6, D59); "Plan my free day" (RK-235); helpers nearby, road-report alerts while riding and battery saving (moved out of R1, D56); ride-out chat and its picture card (RK-226, RK-241); comments and ratings on road sections (RK-015); phone verification, phone login and a verified badge (RK-013, RK-014, RK-217, D4, D37); maintenance log (RK-115); partner offers, the same for every rider (RK-020, D45); a support form in the app.
- **R3 Rewards and partners**: spending points on app options and partner rewards (RK-183…RK-185), partner prizes for official challenges (RK-238), with the stronger checks of §6; Premium pass and payments (RK-018, RK-117…RK-120); partner self-service, booking and statistics (RK-012, RK-019, RK-078, RK-124, RK-125, RK-127, RK-129). Legal review of the points terms first.
- **R4 Touring**: the long-ride planner behind Ride › Long (multi-day routes, stops, per-day distance), country rules, weather per day, trip preparation, trusted-person check-ins, offline-friendly trip cards. Needs a routing provider (cost decision).
- **Native**: background GPS for Record and live location (with Privacy › My location, RK-032; the prototype's Riders layer, D44), crash detection, offline maps (Settings › Map › Download area, RK-007), voice navigation and alerts in an intercom or headset (RK-053), reliable push, mock-location detection and device attestation.
- **Later**: the AI assistant in Help and an AI planner (RK-216, RK-244, D36), smartwatch and GPS unit (RK-218, RK-219), light mode (RK-031), miles (RK-030).

## 6. Points: terms, anti-cheat and phasing
**What earns points** (proposal, D26): a completed quest (points set per quest by the admin, 50–500, default 100); finishing a friend challenge in time (+50 for each rider who does, at most 3 a week); an official challenge (set by the admin); some badges (25–250). Nothing for km as such, speed, time, streaks or invites. At most 1 000 points a day.

**Levels** (D29): ten named levels, as in the prototype, that simply show the points a rider has earned since joining: 0, 100, 300, 600, 1 000, 1 500, 2 200, 3 000, 4 000 and 5 500. The first quest usually brings level 2; the top takes about 55. No separate XP, nothing for km, no bonus for long days. A level unlocks nothing and never moves a rider up the line for help. Spending or expiring points doesn't lower it; only points taken back for cheating do. Friends see it as "My quests and badges" allows.

**Terms** (proposal, D27; final text in M13, legal review before R3):
1. Points have no cash value. They can't be bought, sold, given to another rider or exchanged for money.
2. Points are earned only as the points rules say. RoadKin may correct mistakes and remove points gained against the rules (fake locations, reused photos, several accounts), and tells the rider why; the rider can ask for a review.
3. Points expire at the end of the calendar year after the one in which they were earned (points from 2027 expire on 31 Dec 2028). Spending uses the oldest first. No points expire sooner than 12 months after spending opens.
4. Points end with the account; they can't be moved to another one.
5. What earns points and what rewards cost may change, with 30 days' notice in the app. Points already earned aren't taken away by a change.
6. If the programme ends, riders get at least 3 months' notice to use their points.
7. Partner rewards are given by the partner under its own terms, while stock lasts. Rewards above a set value are checked by RoadKin before they're issued and need a verified phone number.
8. Prizes for official challenges (R3, D45) go to every rider who reaches the goal by the deadline. Never to the first to finish (RK-150), and never by a draw: in Latvia a business needs a lottery permit for that.

**Anti-cheat** (details: ARCHITECTURE.md §9):
- R1, while points can't be spent: GPS checked on the server (200 m, accuracy ≤ 50 m); photos only from the in-app camera, within 10 minutes of the GPS check; travel plausibility between check-ins and in recorded tracks; limits on tries; points once per quest; daily cap; capped challenge bonuses; flagged quests wait for an admin; every admin decision in the audit log.
- R3, before spending opens: automatic duplicate-photo detection, run over the photos kept since R1 too (RK-243); a verified phone number and an account at least 30 days old to redeem; points spendable 7 days after they're earned; admin review for rewards of 2 000 points or more and for any physical item; one redemption per reward per rider; partner-side codes that work once.
- Native: mock-location detection (Android) and device attestation (Play Integrity, App Attest).
- A browser can't detect a faked GPS position. The checks above make cheating slow and visible, not impossible, which is why spending waits.

**Phasing**: R1 earn, see the balance and history, read the rules. R3 spend.

## 7. Map reports and speed cameras
The sketch has a Radars tab and "+ Radar" reports, and the newer prototype has them too, with radar switches in Settings. Decided 5 Dec 2026 (D30), recommended again on 8 Dec (D43): **don't build them.**
- **Germany**: § 23 (1c) StVO forbids the person driving to use an app's speed-camera warning function (€75 and 1 point); the OLG Karlsruhe (7 Feb 2023, 2 ORbs 35 Ss 9/23) applied it to warnings from a passenger's phone too. On a motorcycle the user is the rider.
- **France**: devices and apps may not show where speed checks are (décret 2012-3, art. R413-15 Code de la route: €1 500, 6 points, device seized); only broad "danger zones" are allowed. Since November 2021 (décret 2021-468) a prefect can order apps to hide certain police checks (alcohol and drug checks up to 2 hours, others up to 12).
- **Switzerland**: Art. 98a SVG bans warning devices and public warnings of traffic checks (a Facebook-group warner was fined CHF 1 000); camera-warning apps are illegal.
- **Baltics**: no clear ban on such information found (Latvia's State Police publishes its fixed-camera map), but no legal check either.
- **RK-150**: a radar layer exists to let riders go faster without a fine. That rewards speed, indirectly.

Rider reports are therefore **Accident** and **Observation** (road hazards), with no police or radar category. Revisit only with legal advice per country. The second sketch's Map › Radar warnings, the "radars" notification and the prototype's Radars layer are dropped for the same reason.

## 8. Settings (second sketch)
Settings opens from Home. The sketch's sections and rows, by release; the newer prototype keeps them, apart from some defaults (D48) and its "Later" rows. A row that doesn't work yet is hidden (D39).

| Section | Row | Release | Notes |
|---|---|---|---|
| Account and profile | Name, photo | R1 (built; moves here in M3) | Plus the @handle (built) |
| | Login: email or phone | R1: email or Google | Phone login in R2 (RK-217, D37): it needs paid SMS codes |
| | Password: Change | R1 (M3) | By an emailed code, like Forgot password; a Google-only rider can set one |
| | Log out, Delete account | R1 (built) | This device or all devices; delete as built |
| Privacy | My location | Native (RK-032) | Hidden until live location exists: nothing in R1 shows a rider's position to others, and SOS always sends it to the people it alerts |
| | My rides | R1 (M8, RK-208) | Only me (default) or friends (D38) |
| | My bikes | R1 (M4, RK-209) | Only me (default), friends, or everyone who can see my profile (D38) |
| | Hide ride start and end near home | R1 (M8, RK-207) | On by default; 500 m off both ends of every route others see; no home address stored |
| | Blocked users | R1 (built) | |
| | Not in the sketch: My profile, My quests and badges, Who can find me | R1 (M3; built settings) | Existing settings that need a home; Privacy fits |
| | Not in the sketch: Direct messages | R1 (M7, RK-247) | On or off; on by default, and only friends can ever write (D54) |
| SOS and emergency | Emergency contacts | R1 (M6, RK-089) | Up to 5; phone and email (D21) |
| | Medical information: blood type, notes | R1 (M6, RK-211) | On this phone only (D35, below) |
| | Who receives my SOS: emergency contacts, friends, riders nearby | R1 (M6, RK-210); riders nearby R2 | On by default; per-category rules in D19 |
| Ride and recording | Auto-pause when stopped; Stop recording; Keep screen on | R1 (M8, RK-213) | Keep screen on is what lets the web app record (D22). Stop recording: after 30 or 60 minutes without moving, never "manually only" (D64) |
| | Battery saving | R2 (RK-242) | Moved out of R1 (D56) |
| Notifications | Safety: SOS from riders nearby | R2 (RK-202) | The helper opt-in; off by default (D20); moved out of R1 (D56) |
| | Safety: Accidents, road, radars | R2 (RK-215) as "Accidents and road reports" | No radars (D30); alerts in the app while recording, no push; moved out of R1 (D56) |
| | Social: Chat messages | R1 (M7) | Never the text of a message; each chat can be muted |
| | Social: Friend and group invites | R1 (M6 friends, M7 groups) | With group rides |
| | Quest and progress: New quests; Challenges and awards | R1 (M9–M11) | New quests off by default |
| | Garage and Pitstop: Maintenance reminders | R1 (M8) | |
| | Garage and Pitstop: Top lists and offers | R2 with partner offers | Offers are marketing: off unless the rider turns them on |
| | While riding: Only safety alerts | R1 (M6, RK-123, RK-248) | On by default; riding = riding mode (D63): Start ride, a joined ride-out's time, from M8 a recording; messages as one summary at the end; the rest waits in the inbox (RK-212) |
| Units and language | Distance and speed | Later (RK-030) | km only in R1; the row will say "Distance": no speed anywhere (RK-150) |
| | App language | R1 (built) | |
| Map | Offline maps: Download area | Native (RK-007) | |
| | Radar warnings, Warning sound | Won't (D30) | Removed |
| Connected devices | Intercom or headset | Native (RK-053) | |
| | Smartwatch, GPS unit | Later (RK-218, RK-219) | A GPS unit through GPX files first |
| Appearance | Dark, Light, Automatic | Later (RK-031) | Dark only in R1 |
| Help and support | Ask a question (AI assistant) | Later (RK-216, D36) | A new paid service |
| | FAQ, Contact support, Report a problem | R1 (M13; RK-131, RK-132, RK-214) | By email in R1, a form in R2; with the emergency note |
| About | App version, Terms of use, Privacy policy | R1 (version and licences in M3; terms and policy in M13) | Plus map data and font licences |

The Home bell from the same sketch opens the notifications inbox: R1 (M6, RK-212).

**Medical information (D35).** Blood type and medical notes are health data, a special category under GDPR Art. 9. Proposal: keep them **only on the rider's phone** (the app's own storage, never sent to Supabase), show them in the SOS sheet under "For whoever helps you", and guide the rider to also fill in the phone's own Medical ID (iPhone) or Emergency information (Android).
- For: RoadKin never receives health data, so there is nothing of it to leak, back up, export or delete, and no special-category processing on our side to justify and document (to be confirmed in the M13 legal review). It works offline.
- Against: it is lost with the phone or when the browser's storage is cleared, and doesn't move to a new phone. It is cleared on sign-out on that phone, which protects a shared phone but means typing it again. Above all, a web app can't show anything on a **locked** phone: a helper sees it only if the SOS sheet is open on an unlocked phone. The phone's own Medical ID shows on the lock screen and paramedics know to look for it, which is why the guide matters more than our copy.
- The alternative, storing it on the server (encrypted) and sending it to helpers on SOS, would survive a new phone but needs explicit consent, probably a DPIA, and would hand health data to strangers. That is too much for what a blood-type note adds; medics test before acting anyway.

**Emergency contacts, phone numbers and SMS (D21, D37).** Emergency contacts are third-party personal data: stored owner-only, used only for SOS, and the app asks the rider to tell them.
- With D21 (no paid SMS in R1), a contact is reached automatically **only by email**. A phone number is used when the rider taps "Text my contacts", which opens their own SMS app with the message ready. A contact with only a phone number therefore hears nothing if the rider can't tap. The form asks for an email too and says plainly what reaches each contact. If the team finds that gap too big for the beta, the option is SMS for urgent SOS only (D21).
- Phone login doesn't fit D21: it needs an SMS provider for every login code, and phone-code endpoints attract SMS-pumping fraud (bots requesting codes to premium numbers), which needs CAPTCHA and tight limits. It moves to R2 with phone verification (D4, D37); R1 logs in by email or Google.

## 9. What changes for work already built
Reused as built: sign-in and accounts, the profile (name, photo, @handle, Who can find me, visibility settings), account deletion (new buckets follow its `<rider id>/` folder rule), abandoned sign-up cleanup, Friends (requests, blocks, links, QR, live updates), the ride-out database (tables, reads, writes, limits, races), i18n with Russian, branded emails, PWA and one-tap updates, CI, the shell (SOS pill, sheet, toast, tab bar), Settings.

**The replan of 8 Dec 2026 touches three built things, all in the app, none in the database:**
- **Apex → Pitstop** (M3 task 6, small): the tab's label in three language files, the path with its redirect, one screen and six test files. Riders with an old bookmark are forwarded.
- **Home** (M4 task 3, as planned; the rest as each feature ships): the Garage "Soon" card becomes the main bike's card; the title row becomes the rider's photo and greeting; Friends, Progress and Settings stay and Groups, Chat and Saved routes join them. Nothing built is thrown away.
- **The Ride button** (M4 task 3, as planned): today it shows a generic motorcycle. The rule changes before it is built: the main bike's type instead of "the bike picked last, else the latest added" (old D17).

Reworked by the replan of 5 Dec 2026, still to do:
- SOS sheet (M6): categories, the Call 112 rules, who receives it, medical info; "trusted contacts" are called emergency contacts.
- `ride_outs` and `ride_members` (M5): `kind`, `returns_at`, the bike for the ride; from M7 `group_id` and the visibility `group`, from M12 `route_id`. Additive columns.
- Rider cards, ride-out cards, friend lists and invites (M4): the bike comes from `bikes`, not `profiles.bike_model`.

Removed:
- `profiles.fuel_range_km` and RK-026 (expand/contract, M4); `profiles.bike_model` once bikes replace it (M4); `profiles.role`, replaced by `private.staff` (M7).
- From the old draft data model: XP (`xp_events`, the tachometer gauge; levels return only as a display of points, D29), challenge stakes, the `places` table (partners and a map file take its place).
- Adventure tab and Weather screen (M3, done; weather returns in R2).
- Radar warnings (RK-198, Won't), including the second sketch's radar settings.
- The location setting moves out of R1 (RK-032 → Native): the stored `location_visibility` stays for live location.

## 10. Decisions

### New on 14 Dec 2026
**Decided by the project owner**, with the last two reserve tasks kept for the gate and the regression category:

| # | Needed by | Decision |
|---|---|---|
| D72 | now | **When the reserve runs out.** (1) **The gate**: once the reserve is used up, a found task goes into R1 only if it is about **safety** (SOS and Call 112, riding mode and what may interrupt it, Stop on the recording screen, help requests, emergency contacts: anything that could keep a rider from getting help or take their eyes off the road), **privacy or security** (data shown to someone who shouldn't see it, or kept when it shouldn't be: location, medical info, blocks, visibility settings, RLS, deletion and export, logs), **a blocked test** (a failing or flaky test or CI check that makes PRs untrustworthy, or a live test that can't be done without the fix), or **a regression** (something R1 already shipped stops working for riders: they can't sign in, post or join a ride, save a bike; polishing what works is not a regression). (2) **Everything else waits** on "Found, for R2" (below) with the date, what it is and where it was found, and gets an RK id when R2 is planned; no new batches start, and an open batch is finished as approved. (3) **The last two reserve tasks are kept for the gate**: ordinary fixes may use the reserve only until two are left. (4) Unchanged, made explicit: work a planned task needs for its own "done when" belongs to that task, not a found task; a new idea goes on the R2 list, never into R1. (5) **Past the reserve, gate tasks are counted apart** ("over the reserve"); each moves the dates with the reserve from the next milestone on by about 1.4 days (§3). The margin that counts is M8's, 10 days between its date with the reserve (17 February) and its fixed trigger (27 February), about 7 tasks: **at 4 tasks over the reserve we re-plan then**, with the cut order, rather than waiting for 15 January. (6) Claude Code's note on each finding says which it is and where it goes; the project owner can overrule either way |

### New on 13 Dec 2026
**Decided by the project owner**: D69 after the parked trials on Android (proposed 11 Dec 2026), D71 when the group rules were reviewed:

| # | Needed by | Decision |
|---|---|---|
| D71 | M7 | **Groups riders create, and others can find** (refines D53). **Three join modes**, chosen by the owner and changeable: **Anyone can join** (listed; join at once, with an account at least 7 days old and a photo, at most 5 groups a day), **Ask to join** (listed; an admin approves; the default) and **Invite only** (never listed). **Making a group more open** (Invite only → Ask to join or Anyone can join, Ask to join → Anyone can join) notifies every member and **takes effect 24 hours later**, so members who didn't agree to strangers seeing them can leave first; the notice goes to the inbox and waits during riding mode like everything else. **A rider who joins while such a change waits is told too**: the join or invite screen shows it ("This group becomes open to anyone on {date}"), and they get the same inbox notice when they join. **Making it less open applies at once**, and cancels a change still waiting. **Discovery** by name and a region from a fixed list (Rīga, Kurzeme, Zemgale, Vidzeme, Latgale, all of Latvia), never a location; signed-in riders only; a group whose owner blocked you is never listed. **Name** 3–40 characters, **description** up to 280, an optional **photo** re-encoded on the phone and kept in its uploader's folder (gone with their account; the group then shows its initial). **Report** a group with reasons for its name, description or photo; moderators can reset any of them or close the group, with a reason the owner can ask to have reviewed. One more task in M7 (14) |
| D69 | M8 | **In the web app a ride is recorded only while the screen is on** (tested on Android 10 Dec 2026; the iPhone the same until its drive). Start ride offers **Record this ride** (the phone on a handlebar mount and on USB power; the screen stays on) or **Just ride** (the phone in a pocket: riding mode with only safety alerts, nothing recorded), and remembers the last choice. The first time a rider picks Record, a one-time card (also in Settings › Ride and recording) says recording pauses when the screen locks, a call comes in or another app opens, that the km in between count as a straight line, to set it up before riding off, and that the phone can get hot in strong sun. On Android a "Not charging" line when the phone isn't charging (the iPhone doesn't tell a web page). **The recording screen shows no speed (RK-150) and needs no touch while moving: one large Stop, nothing else to tap.** A Just ride adds no km to the rings, the calendar, badges, challenges or service estimates; SOS and check-ins work as before; the app never nags a rider to mount the phone. Native records with the screen off |

### New on 11 Dec 2026
**Decided by the project owner** after M5 task 3:

| # | Needed by | Decision |
|---|---|---|
| D70 | now | **Fonts: Unbounded and Onest** (option A, rather than Manrope alone). Unbounded for headings and big numbers only, never in the tab bar, buttons, chips or small labels; Onest for everything else, in every language (both have Cyrillic). Self-hosted with the app, no Google Fonts requests; only the Latin, Latin Extended and Cyrillic subsets; at most two families, so the mono font goes; tabular figures for km, times and counts. Replaces Big Shoulders Display, Instrument Sans and JetBrains Mono, and decision Y (Russian in Oswald and Inter). One task against the reserve (F4) |

### Changed on 11 Dec 2026
**Decided by the project owner** when approving M5 task 3:

| # | Needed by | Decision |
|---|---|---|
| D38, I | M5 | **A rider's bike on a ride-out follows their Privacy › My bikes**, on the ride's card and in its rider list, like everywhere else (the rider always sees their own). Until now a ride showed it to whoever saw the ride. Name and photo stay visible to whoever sees the ride (decision I) |
| H | M5 | **The link preview names the leader only if they are findable by name** (Who can find me: everyone), and then by first name only; otherwise it says "a RoadKin rider" |
| G | M5 | Made explicit: for riders who haven't joined, "≈ N km away" and the 50 km filter count from the ride's approximate area, never from the exact pin, so picking map areas can't triangulate the meeting place. Members get the same distance. A pgTAP test checks that a non-member's distances never depend on the pin |
| Links | M5 | Ride ids are random UUIDs, never sequential; a ride's page and the link preview are marked `noindex` |

### New on 10 Dec 2026
**Decided by the project owner** when M5 started:

| # | Needed by | Decision |
|---|---|---|
| D67 | M6, M8 | **A locked phone never ends riding mode early.** When the "still recording" signals stop (the phone locked, the app paused, the phone died), riding mode runs to its normal limits, midnight or 10 hours after it started, or until the rider ends it; it does **not** end 15 minutes after the last signal. Decided before the December recording test, which expects a locked phone to stop the signals (M8 task 1). When a recording has already kept it on past those limits, it ends **30 minutes after the last signal** (decided 10 Dec 2026, rather than the proposed 15): a missing signal can just mean no mobile network, in a forest or on a country road. The gap lengths from the December drives (M8 task 1) may change the 30 |
| D68 | M5 | **"Ride-outs near you" never stores the rider's position.** When the feed opens, the phone takes one position, rounds it to about 1 km (0.01°) and sends it only in the body of that one feed request (never in the address); the database measures the distance to each ride's meeting point and returns "≈ N km away" in whole km. The point is never saved or logged by our code. If location is off, the rider picks an area on the map, kept only on the phone. Friends' rides come first, whatever the distance. No home area in the profile: it would be a stored approximate home address. **Before M5 task 3 ships**, check that the point appears in none of Supabase's logs (API, Postgres, Edge Functions) and write down how it was checked. *Checked and passed 11 Dec 2026 (ARCHITECTURE.md, Ride-outs)* |

### New on 9 Dec 2026
**Decided by the project owner** after M4's live test:

| # | Needed by | Decision |
|---|---|---|
| D66 | M4 | Bike-type icons as **solid filled silhouettes**, for the bike types only; every other icon stays a 1.8 line icon. "Other", a bike without a type and the Ride button without a bike use a filled generic bike. Changes D16's "same 1.8 stroke"; the team's review stays due 15 January 2027 (§3). Offered: redraw in the line style (recommended), filled, or wait for the team's notes |

### New on 8 Dec 2026
**Decided by the project owner:**

| # | Needed by | Decision |
|---|---|---|
| D40 | M3 | The newer prototype is the target. Tabs Home · Quest · Ride · Map · Pitstop; Apex becomes Pitstop on screen; `/apex` forwards to `/pitstop`; Pitstop has Top (routes, bikers, quests) and eight Services |
| D41 | M4 | Main bike: one per rider, shown on the Ride button; "Which bike today?" never changes it. Replaces D17 and updates D16 |
| D42 | M7 | Groups, group rides and group chat in R1, with report, block, leave, admin removal and limits. Replaces D33's release |

**Riding mode and holidays. Approved 8 Dec 2026**, D63 and D65 with changes.

| # | Needed by | Question | Decision |
|---|---|---|---|
| D63 | M6 | "Only safety alerts while riding" (RK-123) knew only recordings, but chat (M7) comes before Record (M8), and a stage 1 or a failed bike test leaves Record out | Recommended was an "I'm riding" switch. *Changed on approval*: **no separate switch**; Start ride on the Ride tab turns riding mode on (only safety alerts, a larger SOS), from M8 the same tap also records; **joined ride-out riders are in riding mode automatically** from the departure to the planned end; it **ends at midnight or after 10 hours**, whichever is first, or when the rider ends it; **chat pushes are held on the server** and summed up at the end ("12 messages while you rode"). Its own task, M6 task 4: R1 is 63 tasks. The tab bar's Ride button keeps opening the tab, so reading the ride-outs never starts a ride; Start ride is the button on the tab (agreed by the project owner) |
| D64 | M8 | Riding mode ends at midnight or after 10 hours, but a recording can run longer. On a long day a ride started at 7:00 would get chat pushes again from 17:00 while still recording | **While a recording runs, riding mode lasts as long as the recording; midnight and 10 hours apply only when nothing is recording.** On approval, checked that a recording always stops by itself: it was planned after 30 minutes without moving, but Settings also offered "Manually", which would keep riding mode on for a forgotten recording. Now it always stops, after 30 minutes (or 60, the rider's choice) within 200 m of one spot, at the latest after 24 hours, with a "Still riding?" warning 2 minutes before; the app's 5-minute "still recording" call lets the server end riding mode when a phone dies |
| D65 | M5 | Holidays | *Decided*: **public holidays only** (24, 25, 26 and 31 December, 1 January). Every date from M5 on moves about five days; the 15 January check expects 23 tasks; triggers M7 by 21 February, M8 by 27 February (its limit). Recommended was "your call" between that, no break and a break from 24 December to 1 January |

**Timing. Approved 8 Dec 2026**, with changes.

| # | Needed by | Question | Decision |
|---|---|---|---|
| D62 | now | R1 timing | §3: 62 tasks (74 with the reserve; *63 and 76 since D63*), planned at **five a week**; beta in **mid-April 2027**; two stages as the fallback, 15 April and 15 June. *Changed on approval*: a planned end date for every milestone; **triggers from those dates instead of fixed ones** (M8 by 22 February, else two stages; M7 by 14 February, else the opening stops waiting for groups and chat; *since D63 and D65: M8 by 27 February, M7 by 21 February*); a list of what needs recording and what stage 2 has without it; a **fixed pace check on 15 January**, besides the one after M4: under five a week, re-plan then; past-ride GPS tracks only with each rider's OK, without their first and last km, never in the repo; 15 May noted as an option for stage 2 if the bike test passes early |

**Where the prototype conflicted with an approved rule. Approved 8 Dec 2026**, D47 with changes. "Keep" means our rule stays.

| # | Needed by | The prototype | Recommendation |
|---|---|---|---|
| D43 | M12 | Radars layer, "+ Radar" reports, radar switches in Settings | **Keep D30**: no radar or speed-camera layer, report, warning or setting (§7) |
| D44 | M7 | Live riders: a Riders layer on the map, "{a friend} is riding nearby" on Home, "143 riders out now" on Sign in, helpers moving on the map | **Keep**: no live positions in the web app. Home's Friends row shows requests; SOS answers are text ("coming, about 15 min"). Live location comes with Native, opt-in (RK-032, RK-014, RK-101) |
| D45 | M11 | Official challenges with partner prizes, a wallet of reward codes | **Keep R3**, with a safe smaller step: R1, the challenge gives points and a limited-edition badge and may name a partner as host; R2, partner offers that are the same for every rider (RK-020), so there is nothing to cheat for; R3, prizes, for everyone who reaches the goal. Never for servicing your own bike or answering an SOS, as in the prototype |
| **D29** | M10 | XP and ten named levels: XP per km, bonuses for 250 and 600 km days, features locked by level, "priority when you ask for help" at level 9 | **Levels yes, XP no**: the ten levels show the points a rider has earned (§6). Nothing per km, no long-day bonus, nothing locked, and never priority for help |
| D46 | M5 | "My location" as the first meeting point of a ride-out | **Keep decision L**: the leader drops a pin; a pin near the phone gets the "meet at a public place" hint |
| D47 | M8, M11 | Rings for daily km and **ride time** (100 km and 2 h a day); "Who do you want to race?", "finish first", bets; 380 km in a day; badges for riding before 7:00, after 22:00 or through three countries in a weekend; a "Fast & smooth" road type | **Keep RK-150**. Rings yes, for distance and ride days, per week; a daily km goal only if the rider sets one; no ride-time goal, which pushes a tired rider on; no points or reminders. *Changed on approval*: an **off-season pause** the rider turns on; **a missed week never counts as a failure**; streaks come in R2 and count **weeks, not days**, and respect the pause. Challenges have a deadline, not a finish order. The badges, bets, day records and road type are dropped |
| D48 | M4, M8 | My location and My rides open to friends, help alerts from strangers on by default | **Keep D38, D20 and D39**: only me, only me, off. Medical info stays on the phone (D35); the prototype does that too |
| D49 | M10 | Check in by GPS alone | **Keep GPS and a photo** taken in the app at the checkpoint |
| D50 | M8 | "Distance and speed" units; average km/h per day in the calendar | **Keep distance only**. Also: friends see a ride's km but not its riding time, because the two together give the average speed |
| D51 | M6 | SOS opens with one tap; one red button for everything; 112 as a note; an SOS can be posted on social media | **Keep ours**: hold 2 s, Call 112 always visible and first when someone may be hurt, help wording for a breakdown, only the groups the rider chose |

**New choices of this plan. Approved 8 Dec 2026**, D54, D55 and D58 with changes.

| # | Needed by | Question | Recommendation |
|---|---|---|---|
| D52 | M3 | Pitstop in Latvian and Russian | **LV Pitstops, RU «Пит-стоп»**: both languages already use the word. The prototype's planner calls stops "pitstops"; we say "stops" there |
| D53 | M7 | Rules for groups | As in M7: open or private, owner and up to 5 admins, members see each other, 3 groups owned, 20 joined, 100 members. *Refined 13 Dec 2026 by D71: three join modes, a delayed change to a more open one, discovery, name, description and photo* |
| D54 | M7 | Rules for chat | As in M7: text only, kept 12 months, no read receipts. *Changed on approval*: **direct messages only between friends** (both accepted), and **any rider can turn them off** |
| D55 | M7 | Who moderates, and when groups open | *Changed on approval*: **two moderators, chosen by the project owner**. Their names stay out of this public repo, like every staff role (ARCHITECTURE.md §3); they get their role by SQL on the dashboard in M7 task 2. They look at reports every day; groups and chat only for a tester list until M13 task 3, since anyone can sign up to the public app |
| D56 | now | R1 scope (replaces D11) | §3: helpers nearby, the ride-out picture card, road-report alerts, battery saving and the support form to R2; the duplicate-photo check to R3; the order for more cuts; the fallback of a beta in two stages (trigger, dates and stages: D62) |
| D57 | M12 | Route library | R1: 10–15 routes by RoadKin to ride, save and post as a ride-out; a route with a quest offers Challenge friends. R2: riders' own routes and challenges to any route |
| D58 | M12 | Data for the map layers and empty Pitstop categories | Pitstop's partners, and OpenStreetMap for the rest (free, no key). *Changed on approval*: show **"© OpenStreetMap contributors"** wherever its places appear; in production use **our own extract of Latvia, never public Overpass servers**; a Pitstop category with no partners yet shows OpenStreetMap places or stays hidden, and **doesn't block the launch** |
| D59 | R2 | Weather and "Plan my free day" | Both R2. Weather from a free source whose terms allow a business: MET Norway looks suitable, while Open-Meteo's free tier is for non-commercial use (updates D6). The planner uses rules; a paid AI waits for revenue (D36) |
| D60 | M11 | Themed challenges and limited editions | One themed challenge a month in R1; daily themes in R2 as suggestions without points; limited editions open at least 7 days (so Midsummer **week**, not the night; no night ride on 11 November) |
| D61 | M12 | Top lists (the prototype ranks bikers by km) | Routes by saves, Quests by completions, Bikers among friends by quests completed; public Bikers in R2, opt-in. **Never by km or time** (D31, RK-150) |

### Open risks
| Since | Risk | What we do |
|---|---|---|
| 10 Dec 2026 | **No iPhone for the December recording test** (M8 task 1). Only an Android phone is at hand; borrowing an iPhone is a dated item (§3, by 20 December) | If there is no iPhone by 31 December: the Android drives are done in December, the iPhone drive by **15 January 2027**. The iPhone is the stricter phone for a web app (a locked screen or another app in front stops the page), so D22's verdict on recording waits for that drive; 15 January is still well before M8 starts (planned end of M7, 29 January; M8's trigger 27 February) |

### Task count and reserve (D62)
R1 is planned at **64 tasks** (63 until D71 added M7 task 9 on 13 Dec 2026). The reserve is a fifth on top, **13 tasks** (64 × 1.2 = 76.8, so 77 in all), and the dates "with the reserve" in §3 are worked out on 77. A **found task** is work that turns up during a task or a live test: it doesn't belong to the 64, it uses the reserve, and the pace checks count planned tasks only (§3). **From 13 Dec 2026, small UI findings are collected into one batch task** (one found task, so one reserve task, for the batch) instead of one task each, unless one is urgent (project owner).

| | Planned | Found | R1 in all |
|---|---|---|---|
| Tasks | 64 | 8 | **72** |
| Closed | 7 | 5 | 12 |
| Open | 57 | 3 | 60 |

| Reserve | Tasks |
|---|---|
| Reserve (77 − 64) | 13 |
| Used by found tasks | 8 (62 %) |
| **Left** | **5**: 3 for any fix, the last 2 only for the gate (D72) |
| Over the reserve (D72) | 0 |

Planned tasks closed: 8 Dec 2026, M3 tasks 3b, 4 and 6 and M4 tasks 1, 2 and 3 (M4's merged on 9 Dec 2026, #5, and passed their live test that day); 10 Dec 2026, M4 task 4.

Found, for R2 (D72: found once the reserve is used up, or by an ordinary fix while only the last two are left, and not through the gate): none yet.

| # | Found | What | Where |
|---|---|---|---|

Found tasks:

| # | Task | Found | Closed |
|---|---|---|---|
| F1 | M3 task 7: Withdraw in two taps (RK-160) | M3's live test, 8 Dec 2026 | 8 Dec 2026 |
| F2 | M4 task 5: Bike page spacing and Delete bike (RK-165) | M4's live test, 9 Dec 2026 | 10 Dec 2026 |
| F3 | M4 task 6: Filled bike-type icons (D66) | M4's live test, 9 Dec 2026 | 10 Dec 2026 |
| F4 | M5 task 7: Fonts, Unbounded and Onest (D70) | The project owner's design change, 11 Dec 2026 | |
| F5 | M5 task 8: Home shows the main bike's whole photo (RK-163) | The project owner, 13 Dec 2026 | 13 Dec 2026 |
| F6 | M5 task 9: Map picker's buttons always on screen | The project owner, 13 Dec 2026 | 13 Dec 2026 |
| F7 | M5 task 10: Small UI fixes, batch 1 (Home's bike photo at once, its card mounted anew) | The project owner and e2e, 14 Dec 2026 | |
| F8 | M5 task 11: SOS never pushed off the screen | E2e, 14 Dec 2026 | |

### Decided earlier

| # | Question | Default if not decided |
|---|---|---|
| D1 | Languages | **Decided 5 Dec 2026: EN, LV and RU**; LT and ET later, when copy is ready |
| D2 | Public or private GitHub repo | Public (free GitHub Pages) |
| D3 | Map tiles provider | **Decided 4 Dec 2026: OpenFreeMap** with MapLibre GL JS; OpenStreetMap attribution on every map |
| D4 | SMS provider for phone verification and paid SMS | R2. R1 sends no paid SMS (D21) |
| D5 | what3words licence | Plus Code + coordinates in R1; what3words if budget allows |
| D6 | Weather data source | Open-Meteo for R2; check LVĢMC terms (*see D59*) |
| D7 | App name: RoadKin vs RideKin | RoadKin |
| D8 | When to move Supabase to Pro ($25/mo, no pausing, 100 GB storage) | Before beta (M13), earlier if photos fill the free 1 GB |
| D9 | Email provider (custom SMTP) and a sending domain | **Interim: Gmail SMTP** from a project Gmail account. Own domain (about €10–20/year) plus Brevo or Resend on their free tier **in M6** (SOS emails need it). When switching, raise Supabase's hourly email limit (ARCHITECTURE.md §6, known limitation) |

**Approved on 5 Dec 2026 as recommended** (milestone numbers of 8 Dec; *italics* say what 8 Dec changed). For D21 the gap is accepted for the beta: an emergency contact with only a phone number hears from RoadKin only when the rider taps "Text my contacts"; no paid SMS in R1.

| # | Needed by | Question | Decision |
|---|---|---|---|
| D10 | now | Order after R1 | R2 Community, R3 Rewards and partners, R4 Touring (§3) |
| D11 | now | First-release scope | As in §4 and §8. If time runs short, move to R2 in this order: Random ride, road report alerts while riding, battery saving, official challenges, Top › Friends, partner quests. *Replaced by D56* |
| D12 | M3 | Kin → Friends in the app? | Yes: Friends / Draugi / Друзья in every screen; RoadKin and the sign-in tagline "Find your kin." stay; code and database keep `kin` |
| D13 | M3 | Default for name search | Keep `link` as the default (GDPR Art. 25); ask once, after the first sign-in, with two equal buttons and nothing pre-selected; changeable in Settings |
| D14 | M3 | Weather (not in the sketch) | Remove the Weather screen now; riding weather returns in R2 as a Map layer and a Home card. *R2 stays; D59* |
| D15 | M4 | `profiles.bike_model` | Move it into each rider's first bike, then drop the column (expand/contract) |
| D16 | M4 | Bike types and icons | 10 types: cruiser/chopper, sport/superbike, naked, adventure, touring, enduro/dual-sport, off-road, scooter, classic/café racer, other; drawn in-house as SVG in the prototype's icon style, reviewed by the team. *Updated by D41: nine types. Chopper/cruiser, sport/street, dirt/enduro (off-road included), adventure, naked, touring, scooter, classic/café racer, other* |
| D17 | M4 | Ride button icon with several bikes | The team's rule (latest added), but once a bike for today has been picked, show that one. *Replaced by D41: the main bike* |
| D18 | M5 | Long ride limits | Departure up to 60 days ahead (short: 14); return date optional, up to 14 days after departure; both count toward the 3 upcoming rides. *8 Dec (D63): a short ride may have a planned end too, the same day; riding mode uses it* |
| D19 | M6 | Who SOS alerts, per category | "Who receives my SOS" in Settings (emergency contacts, friends, riders nearby), all on by default; the sheet shows who will get it before sending. Accident or someone hurt: Call 112 first, then every group switched on. Breakdown, out of fuel, other: friends and riders nearby switched on; emergency contacts only if the rider ticks it for that request. *Riders nearby join in R2 (D56)* |
| D20 | M6 | Helpers nearby in R1 (no phone verification yet) | "SOS from riders nearby" (Notifications › Safety) off by default, though the sketch shows it on, because it keeps the rider's area for 2 hours; offered once after the first recorded ride. Senders need an account at least 7 days old with a photo; helpers see a 1 km area until they tap "I can help"; Block and Report on the help screen; verification in R2. *Moved to R2 (D56); these rules stay* |
| D21 | M6 | SOS channels without paid SMS | Keep it for the beta: push and in-app for riders; email to emergency contacts (the form asks for one); "Text my contacts" from the rider's own phone. A phone-only contact hears nothing if the rider can't tap (§8). If that is too big a gap: SMS for urgent SOS only, through the D9 provider (Brevo also sends SMS) with a monthly cap: a new paid service, your call. Otherwise paid SMS with D4 in R2 |
| D22 | M8, spike early | Record in the web app | Record with the app open and the screen on (wake lock), after the spike passes on iPhone and Android; background recording with Native. If the spike fails, Record waits for Native and service estimates use the odometer only *8 Dec: in two steps. Car and recorded tracks by 31 December (M8 task 1), the real bike in spring (M13 task 6)* |
| D23 | M8 | Keeping recorded tracks | 30 days, then only date, km, time and bike; the owner sees the whole track, friends only if the rider chooses (D38) and without its first and last 500 m; R2 lets a rider keep one as a route |
| D24 | M7 | Admin security | Roles in `private.staff`, granted by SQL only; admin writes need MFA (TOTP); moderators review reports and flags but don't edit quests or points |
| D25 | M9 | Quest text languages | EN and LV required, RU optional (falls back to EN) |
| D26 | M10 | What earns points, how much | §6: quest 50–500 (default 100), friend challenge +50 (3 a week), official challenges and badges as set, 1 000 a day at most |
| D27 | M10 | Points terms | §6: no cash value, not transferable, expire at the end of the next calendar year, end with the account |
| D28 | M10 | Who sees check-in photos, for how long | The rider, admins, and friends allowed by "Who sees my quest progress"; kept until the rider deletes them or the account |
| D29 | M10 | XP and levels from the prototype | Drop them; points and badges only. *Replaced: see D29 above* |
| D30 | M12 | Radar and speed cameras | Not built (§7): no radar layer, report, notification or map setting |
| D31 | M12 | Top lists in R1 | Top quests, and Top among friends; public Top bikers (opt-in) and Top routes in R2; never ranked by speed or km in a day. *See D61: the route library brings Top routes into R1* |
| D32 | M12 | Apex without signing in | Yes, published partners only. *Apex is now Pitstop* |
| D33 | M7 | Groups and chat | R2, together with report and moderation tools; blocks apply; messages kept 12 months. *R1 instead: D42, with the rules in D53–D55* |
| D34 | R2 | Own quests | R2: private or friends-only and without points; published to everyone, with points, after an admin review |
| D35 | M6 | Medical info (blood type, notes) | On the rider's phone only, never on the server; shown in the SOS sheet for whoever helps; plus a guide to the phone's own Medical ID, which works on a locked phone (§8) |
| D36 | Later | "Ask a question: AI assistant" (a new paid service) | Not before R3 brings revenue; FAQ and contact support first. When built: answers only from our FAQ and docs, no personal data sent, a monthly cost cap, labelled as AI, and anything urgent points to SOS and 112 |
| D37 | R2 | Phone login | R2 with phone verification (D4): both need paid SMS, and phone codes attract SMS-pumping fraud (CAPTCHA and limits). R1 logs in by email or Google |
| D38 | M4, M8 | Privacy defaults for the new data | My rides: only me; My bikes: only me; hide ride start and end: on (500 m); profile private and quest progress friends, as built. The bike on a ride-out card stays visible to whoever sees that ride. *Changed 11 Dec 2026: the bike on a ride-out follows My bikes too* |
| D39 | M3 | Settings rows that don't work yet | Hidden, not shown as "Later" (as Groups and Chat on Home). This also hides My location until live location (RK-032 → Native) |

### Decision log
Newest first. The tables above hold the decisions themselves.

| Date | Decided |
|---|---|
| 14 Dec 2026 | **D72 decided** (project owner): when the reserve runs out, found tasks pass a gate (safety, privacy or security, a blocked test, a regression) or wait on "Found, for R2"; the last two reserve tasks are kept for the gate; tasks over the reserve are counted apart, and at four over we re-plan. 8 of the 13 reserve are used: 3 left for any fix, 2 for the gate |
| 14 Dec 2026 | **SOS never pushed off the screen is its own task, now** (project owner): F8, M5 task 11, out of batch 1 because SOS must be on every screen; `overflow: hidden` then `clip` on the frame, the cause found, and an e2e check on every screen and sheet at both sizes. Batch 1 keeps Home's bike photo and its card mounted anew; its placeholder is the card's background with a fade. R1 is 72 tasks; 8 of the 13 reserve are used |
| 14 Dec 2026 | **The first batch of small UI fixes** (project owner): F7, M5 task 10, one found task for the batch: Home's bike photo there at once (kept on the phone, its shape stored at upload, a placeholder and a fade), the photo card mounted anew, and the app's frame scrolled by code (SOS cut off; `overflow: clip`). R1 is 71 tasks; 7 of the 13 reserve are used |
| 14 Dec 2026 | **Failed e2e attempts keep a trace and a screenshot** (project owner), and CI uploads them also when a retry passes, so a one-off failure can be diagnosed (ARCHITECTURE.md §8). The light trace (no filmstrip or DOM snapshots) because the full one doubled the suite's time. Its first CI run diagnosed two flaky tests, fixed in the tests: the touch-target check could start while a sheet was still opening, and the Home photo check could measure while the card was mounted anew |
| 13 Dec 2026 | **Small UI findings go into one batch task** (project owner), one found task for the batch instead of one each, unless one is urgent; 6 of the 13 reserve are used. F6 closed (0.5.7 checked on the phone); the label stays "Use this point". The recording test page's flaky signal check is noted under M8 task 1 and fixed in the test before drive 2 (a fake-clock artifact, not the page) |
| 13 Dec 2026 | **The map picker's buttons stay on screen** (project owner): a found task (F6, M5 task 9), a small PR; Pin the middle of the map and Use this point at the bottom of the sheet at 390×844 and 375×667 in every language, the map in the space left; "Show where I am" never sets the pin. R1 is 70 tasks; 6 of the 13 reserve are used |
| 13 Dec 2026 | **D71 decided** (project owner): riders create groups that others can find; three join modes; a change to a more open mode notifies every member and waits 24 hours, a less open one applies at once; a rider who joins while a change waits sees it on the join or invite screen and gets the same notice (pgTAP checks the delay and every notice); discovery by name and a fixed region list; name, description and an optional photo, which moderators can reset. M7 gets task 9 (14 tasks); R1 is planned at 64 tasks (77 with the reserve). By the plan's rule the dates from M7 on move by one or two days (M7 30 January, 9 February with the reserve; M13 by task count 13 March, 31 March), and M7's trigger by two, to 23 February; M8's stays capped at 27 February |
| 13 Dec 2026 | **Drive 1 postponed, not done** (project owner): checks 1 and 2 stay open; the December deadline stands. **The "new version" card waits during riding mode and a recording** (follows from the riding-mode rule: only safety alerts interrupt; a Reload would end a recording), noted in M6 task 4 and M8 task 3 |
| 13 Dec 2026 | **Home's bike photo shown whole** (project owner): a found task (F5, M5 task 8), its own PR beside the recording test; the card takes the photo's shape up to a height that fits at 390×844 and 375×667, a taller photo whole with a blurred fill, the Garage thumbnails as they are. R1 is 68 tasks; 5 of the 13 reserve are used |
| 13 Dec 2026 | **D69 decided** (project owner): recording only with the screen on, Record this ride or Just ride, and the recording screen with no speed and one large Stop, nothing else to tap while moving. **The December drives split**: drive 1 for accuracy (screen on; on the iPhone the installed app keeps the screen on, not only Safari), drive 2 for interruptions, done by a passenger or by the project owner while stopped; tracks never in the repo, first and last km cut. **The report line** "Across gaps, as straight lines: N km" approved. **The spring bike test additions** approved. Then, the same day: the report line, the plan text and the Stop design approved; **Stop and SOS** at opposite ends of the recording screen and unlike each other; the battery-only ride's rule (15 % an hour; the card says "can use N % or more"); **a recording that stops by itself is saved**, never lost silently |
| 11 Dec 2026 | **D70 decided** (project owner): Unbounded and Onest replace the five fonts, as one task against the reserve (F4, M5 task 7), after M5 task 3; screenshots of Home, the Ride tab and the Garage in EN, LV and RU before merging. R1 is 67 tasks; 4 of the 13 reserve are used |
| 11 Dec 2026 | **D68's log check passed** (project owner and Claude Code): the feed's rounded point is in no Supabase log (ARCHITECTURE.md, Ride-outs). Supabase's API logs (IP, place, ISP, user agent, user id; 1 day on the free plan, 7 on Pro) go on the privacy policy's list for the legal check (M13 task 2); log entries are never copied into the repo or a PR |
| 11 Dec 2026 | **M5 task 3 approved with changes** (project owner): non-members' distances and the 50 km filter from the approximate area (so since M2.2; now tested against the pin), the bike on a ride follows My bikes (D38 and decision I changed), the link preview names the leader only if findable by name (decision H changed), random ride ids and `noindex` on shared rides. PR #9 (M5 tasks 1 and 2, 0.5.1) merged |
| 10 Dec 2026 | **Recording test devices** (project owner): only an Android phone so far. Borrowing an iPhone is a dated item (project owner, by 20 December); its owner can do the parked trial alone and be the passenger on the drive. Without an iPhone by 31 December, the Android drives are done in December and the iPhone drive by 15 January 2027: an open risk (§10) |
| 10 Dec 2026 | **D67 completed**: past the normal limits, riding mode ends 30 minutes after the last "still recording" signal (not 15), to be checked against the drives' gaps. **D68 approved**: "Ride-outs near you" uses a position rounded to about 1 km, sent only in the request body and never stored; a map-picked area on the phone if location is off; friends' rides first; a check of Supabase's logs before it ships. PR #8 (the recording test page, 0.5.0) merged |
| 10 Dec 2026 | **M5 started** on the project owner's go-ahead, with the recording test page first. **D67 decided**: a locked phone never ends riding mode early. Recording test protocol: the reference tracker runs on a separate phone; the drive report has times, gaps and distances, no positions; past-ride GPX files go to a folder outside the repo on the project owner's computer and are deleted after the test |
| 10 Dec 2026 | **The filled bike-type icons approved** by the project owner; they go to the team for its review (due 15 January 2027). **M4 done**; the first pace check (§3) needs no re-plan. M5 starts on the project owner's go-ahead |
| 9 Dec 2026 | **D66 decided**: filled bike-type icons, after M4's live test. M4's live test found two more tasks (M4 tasks 5 and 6, found tasks F2 and F3), so R1 is 66 tasks and 3 of the 13 reserve are used |
| 9 Dec 2026 | **M4 doesn't wait for the team's review of the bike-type icons** (project owner): their OK is a dated item due 15 January 2027 (§3). The task count keeps planned and found tasks apart: R1 is 64 tasks, 63 planned and 1 found, and the found one used 1 of the 13 reserve tasks |
| 8 Dec 2026 | **D64 approved**: a running recording keeps riding mode on; a recording always stops by itself (30 or 60 minutes without moving, 24 hours at most). **D65 decided: public holidays only**, so the dates from M5 on move about five days, the 15 January check expects 23 tasks, M7's trigger is 21 February and M8's 27 February. **Start ride on the Ride tab agreed**: the tab bar button only opens the tab. The replan is done; M3 starts on the project owner's go-ahead |
| 8 Dec 2026 | **D63 approved with changes**: riding mode instead of a switch, from Start ride, automatic during joined ride-outs, ending at midnight or after 10 hours, chat held on the server and summed up. Its own M6 task, so R1 has 63 tasks and every date from M6 on moved a day or two (M8's trigger to 24 February, M7's to 16 February). Non-task items with owners and dates added |
| 8 Dec 2026 | **D62 approved with changes**: five tasks a week, beta mid-April, two-stage fallback; milestone dates, triggers from them, a pace check on 15 January, rules for past-ride GPS tracks, 15 May as an option for stage 2 |
| 8 Dec 2026 | **D29, D43–D46, D48–D53, D56, D57, D59–D61 approved** as recommended. **D47, D54, D55, D58 approved with changes**: off-season pause and weekly streaks; direct messages only between friends and with an off switch; two moderators chosen; our own OpenStreetMap extract, and empty Pitstop categories don't block the launch |
| 8 Dec 2026 | **D40–D42 decided**: the newer prototype is the target and Apex becomes Pitstop; the main bike; groups and chat in R1 |
| 5 Dec 2026 | **D10–D39 approved** as recommended: the five-tab replan and Settings. M2 decisions O–W (Friends requests) and X–Z with D1 (Russian) |
| 4 Dec 2026 | M2 decisions A–N (ride-outs) and D3 (map tiles) |

## 11. Definition of done (every task)
- Works at 390×844 and on desktop; EN, LV and RU strings present, with every plural form.
- RLS policies cover every new table; tested with a second user, and admin-only writes tested with a rider and with an admin without MFA.
- New Storage files sit under `<rider id>/`, so account deletion finds them; photos are re-encoded on the phone (no EXIF or GPS).
- Unit tests for logic; one Playwright test for each new user flow.
- No console errors; Lighthouse PWA and accessibility checks pass.
- Feature IDs referenced in the commit.
