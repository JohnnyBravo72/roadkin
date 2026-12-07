# RoadKin: architecture

## 1. Overview
```
Phone browser / installed PWA (React + TS)
   │  supabase-js (HTTPS + WebSocket)
   ▼
Supabase project
   ├─ Auth (email, magic link, Google; TOTP MFA for staff)
   ├─ Postgres + PostGIS  ← all data, Row Level Security, pg_cron jobs
   ├─ Realtime            ← friend requests, ride members, challenges, SOS answers
   ├─ Storage             ← avatars, bike photos, check-in photos, partner media
   └─ Edge Functions      ← account deletion, SOS dispatch, push, check-in photo checks
GitHub
   ├─ repo (code, docs, migrations)
   └─ Actions → GitHub Pages (static front end; the admin area is a lazy-loaded part of it)
```
No custom server. Business logic that must be trusted runs in Postgres functions (RPC) or Edge Functions, never only in the browser.

Sections marked **Planned** describe the replan of 5 Dec 2026 (PROJECT_PLAN.md §2 and §8, from the team's structure and Settings sketches, which are kept locally and not in the repo); each task rewrites its part as built. "Kin" is the code name of what the app calls Friends (decision D12).

## 2. Repository layout
```
/
├─ CLAUDE.md
├─ docs/                    plan, architecture, design, features (inputs/: team sketches, git-ignored)
├─ prototype/               clickable HTML prototype (design reference)
├─ public/                  icons, manifest assets, email logo
├─ src/
│  ├─ app/                  routes, layout, providers
│  ├─ components/           UI building blocks (Button, Chip, Sheet, Toast, TabBar…)
│  ├─ features/             auth, profile, account, kin (Friends), garage, rideouts, record,
│  │                        quests, points, apex, map, sos, notifications, settings
│  ├─ admin/                the admin area (its own lazy-loaded chunk, M8)
│  ├─ screens/              one file per route
│  ├─ lib/
│  │  ├─ supabase.ts        client
│  │  ├─ api/               data access per feature
│  │  ├─ geo.ts             distance, Plus Code, formatting
│  │  ├─ image/             photo pipeline (avatars, bikes, check-ins, cards)
│  │  └─ database.types.ts  generated
│  ├─ i18n/                 en.json, lv.json, ru.json
│  └─ styles/               tokens.css, global.css
├─ supabase/
│  ├─ migrations/           SQL, one file per change
│  ├─ functions/            Edge Functions (Deno)
│  ├─ templates/            auth email templates
│  ├─ tests/                pgTAP
│  └─ seed.sql              demo quests and partners (local only)
└─ .github/workflows/       ci.yml
```

## 3. Environment and secrets
| Name | Where | Public? |
|---|---|---|
| `VITE_SUPABASE_URL` | `.env.local`, GitHub Actions variable | Yes |
| `VITE_SUPABASE_ANON_KEY` | `.env.local`, GitHub Actions variable | Yes, safe only because RLS is on |
| `VITE_VAPID_PUBLIC_KEY` (M6) | `.env.local`, GitHub Actions variable | Yes (the public half of our push key pair) |
| `SUPABASE_SERVICE_ROLE_KEY` | Given to every Edge Function by Supabase (nobody sets or copies it) | **Never** in the front end or the repo |
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` | GitHub Actions secrets (for `db push` in CI) | No |
| `VAPID_PRIVATE_KEY`, email provider API key (M6, D9) | Supabase function secrets | No |

Staff roles (admin, moderator) are granted with SQL on the dashboard, never in a migration or seed file: the repo is public and must not name who the admins are (§5, Admin).

## 4. Data model
All tables: `id uuid primary key default gen_random_uuid()`, `created_at timestamptz default now()`. Geography columns use `geography(Point, 4326)`.

Every reference to `auth.users` or `profiles` is `on delete cascade` (or `set null` for shared records), so deleting an account leaves nothing of the rider (§6, Account deletion; checked by pgTAP).

### Built (M1–M2)
**profiles**: 1:1 with `auth.users` (`id` = user id). Created by the sign-up trigger `private.handle_new_user()`, deleted with the account (`on delete cascade`). Migration: `supabase/migrations/*_profiles.sql`.
- Public fields: `display_name text` (1–60 chars, tidy), `avatar_path text` (the photo in the private `avatars` bucket: `<id>/avatar-<milliseconds>.webp` or `.jpg`, never another rider's folder), `bike_model text` (*dropped in M4: bikes replace it*), `is_verified_rider bool default false`, `role text default 'rider'` (`rider`, `moderator`, `partner`; *dropped in M8: `private.staff` replaces it*)
- `avatar_path` replaced the first migration's `avatar_url` (expand and contract); `*_drop_profile_avatar_url.sql` dropped it once the app that uses `avatar_path` was live (M1 task 6)
- Private fields: `fuel_range_km int` (*dropped in M4, RK-026 removed*), `language text default 'en'`, `units text default 'km'`, `phone_verified bool default false`
- `profile_visibility text check in ('public','private') default 'private'`: who sees the public fields
- `location_visibility text check in ('nobody','kin','verified','everyone') default 'kin'`
- `quest_progress_visibility text` (same values): from M9 it decides who sees a rider's quest progress, check-in photos and badges (R1 offers nobody, friends and everyone; `verified` waits for R2)
- M2.4 (decisions O and U in PROJECT_PLAN.md M2): `handle text not null unique` (public field; 3–20 characters `a–z 0–9 _ .`, starting with a letter, no `..`, not ending with `.`, stored lower case; a trigger gives every new profile a generated `rider_<6 characters>`, and the migration gave existing riders one), `handle_changed_at timestamptz` (null while the handle is the generated one; `set_handle()` allows a change once per 30 days), `findable_by text check in ('everyone','link','nobody') default 'link'` (private; the owner updates it directly)
- `last_location geography`, `last_location_at timestamptz` (only when the user shares; always set together). Unused in R1: helpers nearby use their own table (`helper_presence`, M6); live location comes with Native.
- The sign-up trigger never blocks a sign-up: the name from the sign-up metadata is tidied, cut to 60 characters or dropped, never rejected.

**kin_links** (M2.1, RK-155; migration `*_kin_links.sql`, tests `supabase/tests/kin.test.sql`): accepted Kin. `requester_id` (who asked or invited), `addressee_id` (who accepted; both → profiles, cascade), `status` (only `'accepted'` since M2.4; requests live in `kin_requests`, blocks in `rider_blocks`), `accepted_at`; one row per pair (unique on the ordered pair), never a rider with themselves.

**kin_invites** (M2.1): `inviter_id → profiles` (cascade), `code_hash bytea unique` (SHA-256 of the code; the code itself is never stored, and riders can't read the hash: 31^8 codes are few enough to try against it), `expires_at` (7 days). Deleted when accepted; expired ones by the nightly job `delete-expired-kin-invites` (03:27 UTC, `private.delete_expired_kin_invites()`). At most 5 open invites per rider: a sixth replaces the oldest.

**private.kin_code_failures** (M2.1): `rider_id → profiles` (cascade), `failed_at`. One row per failed look or accept; only the last hour counts; the nightly job deletes rows older than a day. Not exposed to riders.

Kin requests and Block (M2.4; team feedback 5 Dec 2026, decisions O–W in PROJECT_PLAN.md M2; migration `*_kin_requests.sql`, tests `supabase/tests/kin_requests.test.sql` and `kin_requests_races.test.sql`). All references to `profiles` cascade; existing Kin links and invites were kept:
- **kin_requests**: `id` (random primary key: Realtime sends delete events, with only the key, to every subscriber, so the key names no rider), `sender_id`, `recipient_id` (→ profiles), `created_at`, `status ('pending','declined','withdrawn')`, `answered_at` (null exactly while pending); unique (sender_id, recipient_id), never a rider to themselves. A row lives 30 days from `created_at`, whatever its status, then the nightly job deletes it: that is both the expiry and the 30-day wait before asking the same rider again. Accepting makes the `kin_links` row and deletes the pair's requests.
- **rider_blocks**: `blocker_id`, `blocked_id` (→ profiles), `created_at`; primary key (blocker_id, blocked_id). Kept until unblocked or an account is deleted.
- **private.rider_link_tokens**: `rider_id` (primary key → profiles), `token text unique` (16 characters from the Kin code alphabet, about 80 bits), `created_at`. Behind the personal link and QR; reset makes a new one. Stored as is, since the QR must be shown again; it only lets someone find the rider and send a request.
- **private.kin_searches**: `rider_id → profiles`, `searched_at`, for the search limit; the nightly job deletes rows older than a day.

**ride_outs** (M2.2; migration `*_ride_outs.sql`, tests `supabase/tests/ride_outs.test.sql`; decisions in PROJECT_PLAN.md M2)
- `leader_id → profiles` (cascade), `destination_name text` (1–80), `destination geography null` (unused until routes, R4)
- `meeting_area geography`: the meeting point snapped to the centre of its grid cell (`private.meeting_area`: cells 0.018° of latitude high and about 2 km wide at their latitude, so the centre is at most about 1.42 km from the point). Set by a trigger whenever `ride_meeting_points` changes, never sent by the app; null until the ride has a meeting point. Everything non-members get (distance, radius filter, order) uses this column
- `departs_at timestamptz` (now … 14 days ahead), `pace ('chill','steady','spirited')`, `max_riders smallint` (2–15, leader included), `learners_welcome bool`, `note text null` (≤ 280)
- `visibility ('kin','nearby','everyone') default 'nearby'`, `status ('open','cancelled')`, `cancelled_at`; full, started and past are derived from the member count and the time, never stored
- `plan_changed_at timestamptz`: set when `departs_at` or the meeting point changes (RK-100)
- **Planned (M5)**: `kind text check in ('short','long') default 'short'`; `returns_at timestamptz null` (long rides only, at most 14 days after departure; a long ride may depart up to 60 days ahead, D18); `leader_bike_id → bikes` (set null); `quest_id → quests` (set null, M10 "Ride it together"). `route_id → routes` arrives with R4.

**ride_meeting_points** (M2.2): the exact meeting point, in its own table so plain RLS guards it. `ride_out_id` (primary key → ride_outs, cascade), `meeting_name text` (1–80), `meeting_point geography`, `updated_at`.

**ride_members** (M2.2): `ride_out_id → ride_outs` (cascade), `user_id → profiles` (cascade), `created_at` (when they asked), `status ('requested','joined','declined','left')`, `decided_at`, `plan_confirmed_at` (the rider tapped "Got it" after the last plan change); primary key (ride_out_id, user_id). The leader never has a row (a trigger refuses it). **Planned (M5)**: `bike_id → bikes` (set null), the rider's bike for today.

### Planned (replan 5 Dec 2026)
Texts that the admin writes (quest names, partner descriptions, badge names…) are `jsonb` objects `{"en": …, "lv": …, "ru": …}`: `en` and `lv` required, `ru` optional (D25). Read functions return the object; the app shows the rider's language and falls back to English.

New Storage buckets keep every rider-owned file under `<rider id>/`, so `public.rider_storage_objects` and the `delete-account` function find them with no change.

**profiles, planned columns** (all private: the owner reads them through `my_profile()` and updates them directly; D38 sets the defaults):
- `find_me_asked_at timestamptz null` (M3): "Can riders find you by name?" was answered or closed.
- `bikes_visibility text check in ('nobody','kin','everyone') default 'nobody'` (M4, RK-209): Privacy › My bikes. `everyone` means whoever may see the profile (`can_see_profile`).
- `rides_visibility text check in ('nobody','kin') default 'nobody'` (M7, RK-208): Privacy › My rides.
- `hide_ride_ends bool default true` (M7, RK-207): Privacy › Hide ride start and end near home.
- `helps_nearby bool default false` (M6, D20): Notifications › Safety › SOS from riders nearby.
- `sos_to_contacts`, `sos_to_friends`, `sos_to_nearby bool default true` (M6, RK-210): SOS and emergency › Who receives my SOS.
- Dropped: `bike_model`, `fuel_range_km` (M4), `role` (M8). `location_visibility` stays unused and hidden until live location (Native, RK-032; D39).

**Kept only on the phone, never in the database** (D35): medical information (blood type, medical notes, RK-211) and the Ride and recording settings (RK-213). Medical info sits in the app's own storage on that phone, is cleared on sign-out and account deletion there, and is in no export, backup or log of ours.

#### Garage (M4)
**bikes**: `owner_id → profiles` (cascade), `manufacturer text null` (1–40), `model text` (1–60), `type text null` (`cruiser`, `sport`, `naked`, `adventure`, `touring`, `enduro`, `offroad`, `scooter`, `classic`, `other`; D16), `cc smallint null` (49–3000; empty for electric bikes), `created_at`. Manufacturer and type may be empty only on bikes made from the old `bike_model` text (D15); the app asks the rider to complete them. At most 10 bikes per rider.
**bike_photos**: `bike_id → bikes` (cascade), `owner_id → profiles` (cascade), `path text` (`<rider id>/<bike id>/<milliseconds>.webp|.jpg` in bucket `bike-photos`), `position smallint`; at most 6 per bike; position 0 is the cover.
**bike_service** (owner only, 1:1): `bike_id` (primary key → bikes, cascade), `last_service_on date null`, `last_service_km int null`, `interval_km int null` (500–50 000), `interval_months smallint null` (1–48), `updated_at`.
**odometer_readings** (owner only): `bike_id → bikes` (cascade), `km int` (0–2 000 000), `read_at timestamptz`, `source ('rider','service')`. A lower reading than the last is allowed (a corrected typo, a new instrument) after a confirm in the app.
- `private.bike_label(rider, bike default null)`: "Manufacturer Model" of the given bike; without one, the bike the rider picked last (ride or ride-out), else the latest added (D17). Rider cards, ride-out cards, friend lists and invite answers use it instead of `profiles.bike_model`; the ride-out card passes the ride's bike.
- `bike_status(bike)` (owner): `estimated_km` = the latest reading + km of the rider's finished rides on this bike since that reading; `next_service_km`, `next_service_on`, `due` (`ok`, `soon`: within 500 km or 30 days, `due`), `odometer_check` (30 days or 1 000 estimated km since the last reading).

#### Rides (M7)
**rides**: `rider_id → profiles` (cascade), `bike_id → bikes` (set null), `kind ('free','short','long','random')`, `ride_out_id → ride_outs` (set null), `quest_run_id → quest_runs` (set null), `status ('recording','done','discarded')`, `started_at`, `ended_at`, `distance_m int`, `moving_s int`, `flags text[]`, `track geography(LineString) null`, `track_until timestamptz null` (30 days after the end; D23). **No speed column of any kind** (RK-150): the server neither stores nor returns speeds.
- The owner reads their rides directly. Friends read them only through `rider_rides(rider)` when `rides_visibility = 'kin'` (never across a block): date, km, moving time, bike and, while it is kept, the track, which with `hide_ride_ends` on comes without its first and last 500 m (`ST_LineSubstring` by length; a ride shorter than 1.5 km shows no track). Nobody else reads them (RK-207, RK-208, D38).
- Writes through `start_ride(bike, kind)`, `finish_ride(ride, points jsonb, moving_s)` and `discard_ride(ride)`. `finish_ride` takes the phone's simplified points (`[lng, lat, unix time]`, at most 20 000), drops jumps a motorcycle can't make (a segment implying more than 250 km/h, flagged `jump`), computes `distance_m` with PostGIS, and refuses a ride shorter than 500 m or longer than 24 h.
- Nightly: `track` set to null after `track_until`; totals stay. Discarded rides are deleted.

#### Admin (M8)
**private.staff**: `user_id` (primary key → profiles, cascade), `role ('admin','moderator')`, `granted_at`. No function grants a role: the project owner inserts rows with SQL on the dashboard.
- `private.is_admin()`: a staff row with role `admin` **and** `auth.jwt() ->> 'aal' = 'aal2'` (signed in with TOTP MFA in this session, D24). `private.is_moderator()`: role `admin` or `moderator`, also `aal2`.
- `public.my_staff_role()`: the caller's role or null, without the MFA check, so the app can show the admin entry and ask for the second factor.
**admin_audit_log**: `id bigint generated always as identity`, `at timestamptz`, `actor_id uuid null → profiles` (set null), `action ('insert','update','delete')`, `table_name text`, `row_id text`, `before jsonb`, `after jsonb` (changed columns only). Written by the security-definer trigger `private.audit()` on every admin-managed table (partners, partner locations, quest themes, quests, checkpoints, official challenges, badges, rewards, staff decisions on check-ins and reports, point adjustments). Admins read it; nobody inserts, updates or deletes through the API; a trigger refuses update and delete except from the retention job (24 months).

#### Partners (M8; rewards R3)
**partners**: `category ('school','instructor','shop','rent','service')`, `name text` (1–80), `description jsonb`, `logo_path text null` (public bucket `partner-media`), `website`, `phone`, `email`, `languages text[]`, `status ('draft','published','hidden')`, `created_by → profiles` (set null), `updated_at`.
**partner_locations**: `partner_id → partners` (cascade), `name jsonb null`, `address text`, `location geography`, `opening_hours jsonb`.
**rewards** (R3, outline): `partner_id`, `title jsonb`, `cost_points int`, `stock int null`, `needs_review bool` (2 000 points or more, or a physical item), `valid_until`, `status`. **reward_redemptions** (R3): `reward_id`, `rider_id → profiles` (set null: the partner's record stays), `ledger_id → points_ledger`, `code_hash`, `status ('requested','approved','issued','used','rejected','expired')`, `reviewed_by`, `reviewed_at`.

#### Quests (M8–M10)
**quest_themes**: `slug`, `name jsonb`, `icon`, `position`, `status`.
**quests**: `kind ('thematic','partner')` (`own` in R2, D34), `theme_id → quest_themes null`, `partner_id → partners null` (required for partner quests), `title jsonb`, `summary jsonb`, `difficulty ('easy','medium','hard')`, `beginner_friendly bool`, `route geography(LineString)`, `route_km numeric` (computed from the route), `in_order bool default false` (checkpoints in any order unless set), `points int` (50–500, default 100), `cover_path text null` (`partner-media`), `available_from`, `available_until` (both optional), `status ('draft','published','archived')`, `published_at`, `created_by` (set null), `updated_at`.
- Once published, texts, photo rules and the cover may change; route, checkpoints and points don't. "Copy as new version" archives the old quest; running quests finish on the old one.
**quest_checkpoints**: `quest_id → quests` (cascade), `position smallint`, `name jsonb`, `hint jsonb null`, `photo_rule jsonb` (what the photo must show, e.g. "your bike with the lighthouse"), `location geography`, `radius_m smallint default 200` (50–200: never more than the 200 m rule); unique (quest_id, position).
**quest_runs**: `quest_id → quests` (restrict: quests with runs are archived, never deleted), `rider_id → profiles` (cascade), `started_at`, `completed_at`, `status ('active','completed','abandoned')`, `review ('none','pending','approved','rejected')`; unique (quest_id, rider_id): one run per rider and quest, so points come once (RK-140: an active run waits for another day).
**checkins**: `run_id → quest_runs` (cascade), `checkpoint_id → quest_checkpoints`, `rider_id → profiles` (cascade), `created_at`, `distance_m smallint`, `accuracy_m smallint`, `status ('awaiting_photo','done','flagged','rejected','expired')`, `photo_path text null`, `photo_due_by timestamptz`, `photo_hash bigint null` (64-bit perceptual hash), `flags text[]`, `reviewed_by`, `reviewed_at`. At most one live check-in per run and checkpoint (partial unique index over `awaiting_photo`, `done`, `flagged`). **The rider's position is not stored**, only its distance from the checkpoint and the reported accuracy.
**private.checkin_tries**: `rider_id`, `checkpoint_id`, `tried_at`, `ok`; for the try limit (20 an hour) and the "repeated tries" flag; the nightly job deletes rows older than a day.

#### Challenges (M10)
**challenges**: `kind ('friend','official')`, `quest_id → quests null` (required for friend challenges), `created_by → profiles` (friend: cascade; official: set null), `title jsonb null` (official), `goal ('quest','quests_in_theme','quests','checkpoints','km')`, `goal_value int`, `theme_id null`, `starts_at`, `ends_at` (friend: 1–30 days; a `km` goal runs at least 7 days, RK-150), `bonus_points int` (friend: 50 by the points rules; official: set by the admin), `status ('open','closed','cancelled')`.
**challenge_members**: `challenge_id → challenges` (cascade), `rider_id → profiles` (cascade), `invited_by`, `status ('invited','accepted','declined','completed')`, `answered_at`, `completed_at`; primary key (challenge_id, rider_id). A friend challenge invites up to 10 accepted friends, never across a block. Accepting shares the rider's progress on that quest with the challenge's members, whatever `quest_progress_visibility` says.

#### Points and badges (M9–M10)
**points_ledger** (append-only): `id bigint generated always as identity`, `rider_id → profiles` (cascade), `amount int` (never 0), `kind ('quest','challenge','official_challenge','badge','adjustment','reversal','expiry','spend')`, `source_id uuid null` (the run, challenge, badge or redemption), `reverses bigint null → points_ledger`, `note text null` (shown to the rider for adjustments and reversals), `created_by uuid null` (the admin, set null), `created_at`.
- Unique (rider_id, kind, source_id) for the earning kinds: the same quest, challenge or badge pays once.
- Balance = the sum of `amount`; points from year Y expire on 31 Dec of Y + 1 (D27): a nightly job on 1 Jan writes `expiry` rows for what is left of them, oldest first. Spending (R3) also uses the oldest first.
- Nobody writes it directly. Only security-definer functions do: `private.award_points` (daily cap of 1 000, counted per Riga calendar day), `admin_adjust_points` (admin with MFA, audited, note required), the expiry job and, in R3, redemption. A trigger refuses every update, and every delete except the cascade when the rider's account is deleted.
**badges**: `code text unique`, `kind ('distance','quests','theme','community','garage','season')`, `name jsonb`, `description jsonb`, `icon text`, `threshold int`, `theme_id null`, `points int default 0` (0–250), `status ('active','retired')`. No kind can measure speed, km in one day or daily streaks (RK-150); the admin form says so.
**rider_badges**: `rider_id → profiles` (cascade), `badge_id → badges`, `earned_at`; primary key (rider_id, badge_id). `private.award_badges(rider)` runs after a finished ride, run, challenge or garage change; it is idempotent.

#### Map reports (M11)
**road_reports**: `reporter_id → profiles` (set null: a report stays useful after its author leaves), `kind ('accident','observation')`, `subtype text null` (observation only: `gravel`, `roadworks`, `oil`, `animals`, `pothole`, `water`, `obstacle`, `broken_down_vehicle`, `poor_visibility`), `location geography`, `accuracy_m smallint`, `created_at`, `expires_at`, `status ('active','gone','hidden')`. No free text, no photos in R1; **no police, radar or speed-camera kind** (D30).
- Expiry: accident 2 h; animals, obstacle, broken-down vehicle, poor visibility 3 h; oil, water 12 h; gravel, pothole 7 days; roadworks 14 days. "Still there" extends it; three "Gone" votes (or the reporter's own) end it.
**road_report_votes**: `report_id → road_reports` (cascade), `rider_id → profiles` (cascade), `still_there bool`, `voted_at`; primary key (report_id, rider_id).

#### SOS, helpers and notifications (M6)
**emergency_contacts** (RK-089; the Settings sketch's name for trusted contacts): `owner_id → profiles` (cascade), `name text` (1–60), `phone text null` (E.164), `email text null`, `language ('en','lv','ru')`, `created_at`; a phone or an email; at most 5. Only email reaches a contact automatically in R1 (D21).
**sos_events**: `rider_id → profiles` (cascade), `category ('accident','breakdown','out_of_fuel','other')`, `someone_hurt bool` (true for an accident), `urgent bool` (generated: accident or someone hurt), `to_contacts`, `to_friends`, `to_nearby bool` (who this request goes to, fixed when it is sent: from Who receives my SOS; for a non-urgent request, contacts only if the rider ticked them, D19), `location geography`, `accuracy_m smallint`, `plus_code text`, `status ('active','resolved','cancelled')`, `created_at`, `ended_at`. One active event per rider; deleted 30 days after it ends. No medical information (D35).
**sos_recipients**: `sos_id → sos_events` (cascade), `rider_id → profiles null` (cascade), `contact_id → emergency_contacts null` (set null), `reason ('friend','helper','contact')`, `channel ('push','in_app','email')`, `notified_at`, `status ('notified','seen','coming','cant_help')`, `eta_min smallint null`, `answered_at`.
**helper_presence**: `rider_id` (primary key → profiles, cascade), `area geography` (the centre of a cell about 1 km wide, like ride-outs' `meeting_area` but finer), `seen_at`. Written by `i_am_here(lat, lng)` only while `helps_nearby` is on and the app is open (at most every 5 minutes); rows older than 2 hours are ignored and deleted hourly. No rider can read it.
**push_subscriptions**: `rider_id → profiles` (cascade), `endpoint text unique`, `p256dh`, `auth`, `created_at`, `last_ok_at`.
**notification_prefs**: `rider_id` (primary key → profiles, cascade), `kinds jsonb` (on or off per kind, grouped as in the Settings sketch: safety, social, quest and progress, garage and Apex; new quests and offers off by default), `only_safety_while_riding bool default true` (RK-123), `riding_until timestamptz null` (set by `start_ride` to 2 hours ahead and moved on while the ride uploads, cleared by `finish_ride` and `discard_ride`: "riding" means a recording is in progress). While riding, `notify` sends only safety kinds (help requests, SOS answers); the rest go to the inbox without a push. Help requests to the rider's friends and helpers are always delivered.
**notifications** (the inbox behind the Home bell, RK-212): `rider_id → profiles` (cascade), `kind text`, `data jsonb` (ids and names to build the text in the rider's language; never a position), `created_at`, `read_at`. Written only by `notify` and security-definer functions; the owner reads and marks read; deleted after 30 days.

#### Support (M12)
**support_requests** (RK-131, RK-132, RK-214): `rider_id → profiles` (cascade: the rider's words go with the account), `kind ('question','problem')`, `message text` (1–2 000), `reply_email text` (the account's email when sent), `app_version`, `language`, `status ('open','answered','closed')`, `created_at`, `handled_by` (set null), `handled_at`. Sent through `contact_support(kind, message)` (5 a day); admins and moderators with MFA read and handle them; replies go by email from the support address; deleted 12 months after it is closed. Not a way to ask for help: the form says to press SOS or call 112.

#### Reports and moderation (M8)
**reports**: `reporter_id → profiles` (set null), `target_rider_id → profiles` (cascade), `context ('profile','ride_out','help_request','challenge')`, `context_id uuid null`, `reason ('spam','harassment','fake','unsafe','other')`, `note text null` (≤ 500), `status ('open','actioned','dismissed')`, `handled_by`, `handled_at`, `created_at`. Kept 12 months after it is handled.

#### R2 (outline only)
`messages` and `conversations` (friends and joined ride-out riders), `groups` and `group_members`, own quests (`quests.kind = 'own'` with `owner_id` and `visibility`), `places` for fuel, food and stays, route sharing from recorded tracks.

## 5. Security rules (RLS)
### Built (M1–M2)
- `profiles` (done in M1.1): RLS for rows, column privileges for fields.
  - Not signed in: nothing.
  - Signed in: the public fields (`id`, `display_name`, `avatar_path`, `bike_model`, `is_verified_rider`, `role`, `created_at`, and `handle` from M2.4) of profiles with `profile_visibility = 'public'` whose owner is findable by everyone (`findable_by = 'everyone'`, M2.4), and of their own. Read them with explicit column lists: `select *` on the table is refused. (`bike_model` leaves in M4, `role` in M8.)
  - Since M2.4 one rule decides who reads a profile: `private.can_see_profile(rider)` (own; public and findable by everyone; accepted Kin; what ride-outs show; a rider whose Kin request is waiting for the reader), never when the rider has blocked the reader. It replaced the three rules from M1.1, M2.1 and M2.2.
  - Private profiles: the owner and accepted Kin (see below).
  - The owner reads the whole profile through `public.my_profile()` (security definer) and can update only `display_name`, `avatar_path`, `bike_model`, `fuel_range_km`, `language`, `units` and the three visibility settings (and `findable_by`). Never the verified flags, `role` or the location; no direct insert or delete. Planned: `bike_model` and `fuel_range_km` leave (M4); `find_me_asked_at` (M3) and `helps_nearby` (M6) join.
  - Accepted Kin (M2.1) read each other's public fields, also of a private profile, and so each other's photos (the Storage rule asks the profiles read rule).
  - Supabase's advisor warns that signed-in users can execute `my_profile()`, a security-definer function (lint 0029). That is intended: it returns only the caller's own row (`id = auth.uid()`), which the pgTAP tests check.
  - `last_location` is readable by nobody else; nothing writes it in R1.
  - Helper functions live in the `private` schema, which the Data API doesn't expose. Signed-in riders may use the schema (Storage rules call `private.my_avatar_file_count()`), but execute on every function there is revoked from public, now and by default: riders run only the helpers granted to them.
- Storage bucket `avatars` (M1.4; migration `*_profile_photos.sql`, tests `supabase/tests/avatars.test.sql`): private, 512 KB at most, `image/webp` and `image/jpeg` only.
  - Not signed in: nothing.
  - Signed in: read the photos of the profiles they can see. The rule asks the profiles read rule, so `profile_visibility` (and Kin) decides.
  - The owner adds files only as `<own id>/avatar-<number>.webp|.jpg`, at most two at a time (the photo and the one it replaces), and only while their profile exists (M1.5: a deleted account's last token can't upload); deletes only their own. No update rule: files are never changed, moved or overwritten.
- `public.rider_storage_objects(rider)` (M1.5): every Storage file of a rider, for the `delete-account` Edge Function. Execute for `service_role` only; riders and visitors get "permission denied".
- `kin_links`, `kin_invites` (M2.1, RK-155): each rider reads their own links and invites; everything else goes through security-definer functions for signed-in riders only (create an invite, look at one, accept a code, remove a Kin, list my Kin). Looking (`peek_kin_invite`) and accepting check the code's hash and expiry and refuse the rider's own code. Their failed tries count toward **one shared limit of 10 an hour per rider**, so looking can't be used to guess codes; at the limit both refuse even a valid code. The `profiles` read policy is extended to accepted Kin.
  - Answers (`result`): `ok`, `already_kin` (the invite stays usable), `own` (the rider's own code), `invalid` (unknown, expired, wrong shape, used, or the inviter blocked the rider: one answer for all) and `too_many_tries`. Only `invalid` counts as a failed try. The functions answer instead of raising an error, so the recorded try isn't rolled back; tries are serialised per rider (advisory lock), so parallel requests can't get past the limit.
  - `peek_kin_invite` shows the inviter's name and motorcycle, not the photo: a private profile's photo stays hidden until they are Kin.
  - A deleted account's last token gets "permission denied" from every Kin function (no profile, no Kin).
- Kin requests and blocks (M2.4; decisions O–W in PROJECT_PLAN.md M2). Writes only through security-definer functions for signed-in riders with a profile; no direct insert, update or delete.
  - Blocks (decision R) are applied in three places, which everything else goes through: `private.can_see_profile` (the profiles rule above; the photo rule asks it), `private.can_see_ride_out` (false when the leader and the reader have blocked each other either way; the leader still sees their own ride) and a **restrictive** `ride_members` rule that hides the rows of members who blocked the reader (they still count toward "+N riders"). `request_to_join` checks blocks again once it holds the ride's lock, and `block_rider` locks the rides it changes, so a join can't slip past a block. Planned features reuse these helpers: challenges, help requests, Top lists and bike photos ask `can_see_profile` or check `rider_blocks` both ways.
  - Who can reach a rider (decision O, `private.can_reach`): `everyone` riders always; `link` riders by their full @handle, their link token, a ride on which the caller can see them (`private.ride_shows_profile`), or a ride they rode together in the last 30 days; `nobody` riders never. Never across a block. A request to a rider out of reach, one who blocked the caller or one who doesn't exist gets one answer: `unavailable`.
  - `kin_requests` select: the recipient sees their own `pending` rows less than 30 days old (for the badge, and Realtime in M3). Senders have no table rule: their outgoing list comes from `my_kin_requests()`, which lists a declined request like a waiting one, so a decline is never visible to the sender, through any function or answer.
  - `rider_blocks` select: the blocker sees their own rows. The blocked rider sees nothing. `private.rider_link_tokens` and `private.kin_searches`: no rider access.
  - A rider card (`public.rider_card`): `rider_id`, `handle`, `display_name` (always), `avatar_path` and `bike_model` (only when the reader may see the profile), `relationship` (`self`, `kin`, `asks_you`, `requested`: an open request, declined ones too, `blocked`: the reader blocked them, or `none`) and `can_request`. (From M4 `bike_model` carries `private.bike_label`.)
  - Functions (answers in brackets; rule failures raise 22023 with `profile.<rule>` or `kin.<rule>`, like ride-outs):
    - `set_handle(handle)` returns the saved handle (`profile.handle_format`, `profile.handle_reserved`, `profile.handle_too_soon`, `profile.handle_taken`). The same handle again changes nothing. `findable_by` is updated directly (column privilege; riders can't read anyone else's).
    - `search_riders(query)`: never the caller or a rider blocked either way. First the rider whose full @handle is the query (`everyone` and `link` riders), then `everyone` riders whose handle or any word of whose name starts with the query, accents ignored (`unaccent`, so "janis" finds "Jānis"); 2–60 characters (`kin.query`); at most 20 cards; 60 searches an hour per rider (`kin.too_many_searches`).
    - `rider_profile(rider, found_with default null)`: a card when the reader may see the profile, can reach the rider (`found_with`: full @handle or link token) or already has a relationship with them; no row otherwise, and never for a rider who blocked the reader. `rider_by_link(link_token)`: the card behind a link or QR; no row for an unknown or reset token, a `nobody` rider or a block either way.
    - `send_kin_request(rider, found_with default null)` returns `(result, ask_again_at)`: `requested`, `kin` (they had asked you and not withdrawn, a request you declined included: Kin at once), `already_kin`, `already_requested` (also when it was declined), `wait` (you withdrew one less than 30 days ago; `ask_again_at` says when), `daily_limit` (20 in 24 hours) or `unavailable`. One request at a time per sender and per pair (advisory locks), so two at once can't pass the limit, and two riders asking each other at once become Kin once (race tests).
    - `answer_kin_request(sender, accept)` (`kin`, `declined`, `not_pending`; null `accept` raises `kin.accept`); `withdraw_kin_request(rider)` (boolean; the 30 days still count from when it was sent); `my_kin_requests()` (`direction` incoming or outgoing, the other rider's card fields, `sent_at`, `expires_at`); `kin_suggestions()` (decision V, at most 20 cards, most recent ride first).
    - `block_rider(rider)` (all of decision R in one transaction; true when new; `kin.own`, `kin.not_found`), `unblock_rider(rider)` (Kin and ride places don't come back), `my_blocked_riders()`.
    - `my_rider_link()` (the caller's token, made on first use) and `reset_rider_link()` (a new one; the old link stops working).
    - Invites: `open_kin_invite(code)` turns a valid invite into a pending request from the inviter to the caller, uses the invite up, and answers like `peek_kin_invite` plus `kin` (the caller had asked the inviter already) and the inviter's `handle`. The request counts toward the inviter's daily 20. `check_kin_code` reads blocks from `rider_blocks`. `accept_kin_invite` still makes Kin at once, for the app that is live until the Friends screens ship (M3); a later migration drops it.
  - Nightly: `private.delete_expired_kin_invites()` also deletes requests older than 30 days and searches older than a day.
- Ride-outs (M2.2–3). One helper, `private.can_see_ride_out(ride_out_id)`, decides visibility for the RLS policies and for every function, so they can't disagree:
  - The leader always (until the nightly cleanup). Riders with a member row (requested, joined, declined, left) until 12 h after departure, cancelled or not. While a ride is open and until 30 min after departure: for `kin`, the leader's accepted Kin; for `nearby` and `everyone`, any signed-in rider who still has a profile (decision D; "nearby" limits the feed, not access, since the searching rider's position can't be trusted).
  - `ride_outs` select: signed-in riders who can see the ride. Signed-out visitors read nothing; `public_ride_out(id)` returns one `everyone` ride's approximate card with the leader's **first name only** (first word of `display_name`), and never lists rides.
  - `ride_meeting_points` select: the leader, and joined riders until 12 h after departure, whatever the visibility (Kin too).
  - `ride_members` select: own rows; the leader sees all rows of their ride; joined riders see every joined row. Anyone else who can see the ride sees only the joined rows of riders whose profiles they may see anyway (public and findable by everyone, their Kin; since M2.4 never one who blocked them): private-profile members have no row or id for them and count only toward `rider_count` ("+N riders", decision J).
  - `profiles` read policy extended (`private.ride_shows_profile`): a ride's leader to whoever can see the ride (name, photo, bike, even if private; the form says so); everyone with a member row to the leader; joined riders to each other while they see the ride.
  - No direct insert, update or delete on these tables: only the functions of M2.3 (migration `*_ride_out_writes.sql`, tests `ride_out_writes.test.sql` and `ride_outs_races.test.sql`), all security definer for signed-in riders with a profile:
    - `post_ride_out`: departure later than now and within 14 days, 2–15 riders, names 1–80 characters (tidied to one line), note up to 280 (blank = none). At most 3 upcoming (open, not yet left) rides per leader, checked under a per-leader advisory lock, so two posts at the same moment can't both pass. Planned (M5): `kind`, `returns_at`, the leader's bike, and up to 60 days ahead for long rides.
    - `update_ride_out` (until departure; the size never below the riders already joined + 1), `move_meeting_point` (until 12 h after departure), `cancel_ride_out` (until departure; final). Leader only. A new time or a moved point is a plan change: `plan_changed_at` is set and every member's `plan_confirmed_at` ("Got it") cleared; other edits, and renaming the place without moving it, are not. Narrowing the visibility removes no one.
    - `request_to_join`: the leader's Kin on a Kin ride join at once, everyone else asks (decision E). Answers `joined`, `requested`, `already`, `declined` (a declined or removed rider can't ask again), `full`, `own` (the leader can't join their own ride; a trigger also refuses the row) or `closed` (can't see it, cancelled or left). A rider who left may ask again. Planned (M5): the rider's bike for today.
    - `answer_request` (`joined`, `declined`, `full`: the request stays, `not_pending`, `closed`), `leave_ride_out` (a request or a place, before departure; the row stays as `left`), `confirm_plan` ("Got it", joined riders only).
    - `remove_rider` (safety: `nearby` and `everyone` rides bring strangers): the leader takes a joined rider or a request off the ride at any time. The rider becomes `declined`: the exact meeting point, the member list and the other members' private profiles are gone at once, and they can't ask again.
    - Places are taken under the ride's row lock (`for update`), so the last place goes to exactly one rider; the race tests prove it with two real connections (dblink, created only inside the test).
    - Rule failures raise SQLSTATE 22023 with the message `ride_out.<rule>` (`departs_at`, `max_riders`, `too_many_upcoming`, `max_riders_below_joined`, `destination`, `meeting_name`, `meeting_point`, `note`, `pace`, `visibility`) for the app to show; `ride_out.not_found` (P0002) when there is no such ride or the caller doesn't lead it; `ride_out.closed` (55000) for a cancelled ride or one that has left.

### Planned (replan 5 Dec 2026)
General rules for every new table: RLS on in the same migration; riders write through security-definer functions that check the caller has a profile, unless a row is plainly the rider's own (bikes, emergency contacts, push subscriptions); rule failures raise 22023 with `<area>.<rule>` codes the app translates; blocks apply both ways wherever one rider meets another.

- **Garage** (M4): `bikes` and `bike_photos` select: the owner, and others by the owner's `bikes_visibility` (`kin`: accepted friends; `everyone`: whoever may see the profile; never across a block). A ride-out shows the bike picked for that ride (label and type only, no photos) to whoever can see the ride, whatever the setting; the posting form says so (D38). Insert, update and delete: the owner (at most 10 bikes, 6 photos a bike). `bike_service` and `odometer_readings`: the owner only. Bucket `bike-photos`: private, 1 MB, WebP or JPEG; read like `bike_photos`; the owner adds files only under `<own id>/<own bike id>/` while their profile exists; no update.
- **Rides** (M7): `rides` select: the owner only; friends get totals and the shortened track through `rider_rides` when the owner allows it (§4, Rides); writes through the functions; no speed in any answer. pgTAP: a friend gets the track without its first and last 500 m, a stranger and a blocked rider get nothing, and `hide_ride_ends` off gives the whole track.
- **Admin** (M8): every admin-managed table has a select policy for riders (published rows only) and insert, update and delete policies `using (private.is_admin())`, so without MFA even an admin can't write. `private.staff` has no rider access; `admin_audit_log` select for admins only. The `/admin` route guard only hides screens; pgTAP checks each table with a rider, a moderator, an admin at `aal1` and an admin at `aal2`.
- **Partners** (M8): published partners and their locations readable by everyone, signed out too (D32); bucket `partner-media` public read, admin write.
- **Quests** (M8–M9): `quest_themes`, `quests`, `quest_checkpoints`: published (and available) rows to signed-in riders, everything to admins. `quest_runs` and `checkins` select: the owner, moderators (review), and riders allowed by the owner's `quest_progress_visibility` or a shared challenge; writes only through `start_quest`, `start_checkin`, `finish_checkin`, `abandon_quest` and the review functions (moderators, MFA).
  - Bucket `checkin-photos`: private, 1.5 MB, WebP or JPEG. Insert only as `<own id>/<check-in id>.webp|.jpg` for one of the rider's own check-ins that is `awaiting_photo` and before `photo_due_by` (`private.checkin_photo_slot(name)`); no update. Read: like `checkins`. The owner may delete a photo; the check-in stays done.
- **Challenges** (M10): members read their challenges and each other's progress on that quest; friend challenges are created and answered through functions that check friendship and blocks; official ones are admin-managed.
- **Points and badges** (M9–M10): `points_ledger` select: the owner only (balance and history); no write policy for anyone (functions only; triggers refuse update and delete). `badges` readable by everyone signed in; `rider_badges` select: the owner and riders allowed by `quest_progress_visibility`.
- **Map reports** (M11): signed-in riders read active reports through column privileges that leave out `reporter_id` (moderators see it); writes through `report_road(kind, subtype, lat, lng, accuracy)` (accuracy ≤ 100 m, 10 an hour; the same subtype within 200 m counts as a "Still there" vote) and `vote_road_report`.
- **SOS** (M6): `emergency_contacts`, `push_subscriptions`, `notification_prefs`, `notifications`: the owner only. `sos_events`: the owner; created by `request_help(category, someone_hurt, lat, lng, accuracy, to_contacts)` (one active, 5 a day), which copies the rider's Who receives my SOS switches into the event (`to_contacts` asks for contacts on a non-urgent request; D19). A recipient rider reads an event only through `help_request(sos)` while it is active: friends get the exact point; helpers get the 1 km area until they answer "coming" (`answer_help_request`). `sos_recipients` select: the event's owner (who is coming) and the recipient's own row. `helper_presence`: no rider access; `sos-dispatch` reads it with the service role. Helper alerts need a sender account at least 7 days old with a photo (D20); friends and emergency contacts are alerted whenever the event says so.
- **Reports** (M8): insert through `report_rider(...)` (10 a day); moderators with MFA read and handle them; the reporter only sees "Thanks".
- **Support** (M12): `support_requests` insert through `contact_support`; the sender reads their own; moderators and admins with MFA read and update the rest.

## 6. Key flows
**Sign-in** (M1.2; `src/lib/api/auth.ts`, `src/features/auth/`, Sign in screen):
- Email and password, or passwordless. Every email carries a **code typed into the app**, never a link: sign-up confirmation (`verifyOtp` type `email`), sign-in code (`signInWithOtp`, type `email`) and password reset (`resetPasswordForEmail`, then `verifyOtp` type `recovery` and `updateUser`). A link would only complete in the browser that asked for it, which breaks the installed iPhone app.
- Email templates (Supabase dashboard): "Confirm sign up", "Magic link or OTP" and "Reset password" contain `{{ .Token }}` and no `{{ .ConfirmationURL }}`. Copies with their subjects live in `supabase/templates/` (the local stack uses them); keep both in step.
- Their look: branded HTML that every mail app can show (tables, inline styles, system fonts, no scripts or links): a dark header with the logo, which GitHub Pages serves from `public/email/` (outside the app's offline cache), the code large as copyable text, and the subject starting with the code, so Gmail offers "Copy code". Details and previews in `supabase/templates/README.md`.
- Their language (M2.5, decision X): subject and body pick Latvian or Russian from the account's user metadata `language`; anything else gets English. The app writes it (`src/features/auth/useAccountLanguage.ts`, `saveAccountLanguage` in `auth.ts`): new accounts get the app's language with sign-up (`signUp` and `signInWithOtp` send it as `data`, which Supabase saves before the first email); after signing in and on every switch, the app's language is saved when it differs, except on a device where the rider never chose a language, which follows the account instead. Supabase renders templates with Go's `html/template`, and a render error sends no email and rolls a sign-up back, so the templates only compare the value as text (`check_templates.go`, run in CI, renders them for ten kinds of metadata and checks language, code, colours and logo).
- Google: PKCE redirect; Google returns to `/sign-in` with `?code=`, which supabase-js exchanges and removes. Sign in shows nothing until the session is read, so the form doesn't flash.
  - Failed returns carry Supabase's error in the address (`error`, `error_code`, `error_description`, in the query and after `#`). `src/features/auth/authRedirect.ts` turns any such address into `/sign-in?google=expired|failed` at start-up, before the router and supabase-js read it.
  - Signed in after all: on to Home, no message. Otherwise Sign in explains it.
  - Each Google attempt has a one-time state that Supabase deletes once the app has its session. Google's pages stay in the browser history, so Back after signing in can reach Google's account chooser and send the used state again. Supabase refuses it (`bad_oauth_state`, "OAuth state not found or expired") and, not knowing where it started, returns to the Site URL. Refusing is right (it blocks replayed sign-ins), and no web app can remove another site's history entries, so the app makes it harmless and explains it: "expired or already used".
- An email that already has an account (including one made with Google): sign-up and "Send a new code" get the same answer as for a new account, and no email goes out. The screen never tells the two apart (Supabase's raw answer could, through its empty `identities` list). Every sign-up's code step says why a code may not come and offers "Sign in instead"; a wrong password mentions Continue with Google.
- An address that signed up but was never confirmed (RK-154; Supabase Auth v2.199, read from its source):
  - Signing up again sends a new code for the same account; the old code stops working. Supabase keeps the first sign-up's password, since it can't know who typed it. So right after the code is confirmed, the app saves the password typed this time with `updateUser` (`verifySignUpCode`); "same password" (422) counts as saved. That password stays in memory between the form and the code step, nowhere else. If the save fails, the rider is still signed in and a toast points to a password reset. This also means that whoever signed up with someone else's address first doesn't keep a working password once the owner confirms.
  - The app sends that save only after a repeated sign-up. Supabase then answers with the existing account, whose newest code (`confirmation_sent_at`) went out more than 5 s after `created_at`. A new account's code goes out within a second, and the made-up answer for a confirmed address has both times equal, so neither gets a save. Nothing on screen depends on it.
  - Supabase emails an address at most once a minute. Within that minute it refuses with 429 `over_email_send_rate_limit`, "For security purposes, you can only request this after N seconds." The app then opens the code step anyway (the code sent moments ago still works), and "New code in N s" counts down from Supabase's number; "Send a new code" does the same. The project's hourly email limit has the same error code but says "email rate limit exceeded": that stays an error ("Too many tries"), since no code went out (see the known limitation below). A confirmed address never gets the 429 and its code step counts down from 60, so the screens differ only in that number, and only for an address that is not a confirmed account.
  - Signing in with the first password gets "email not confirmed": the app asks for a new code (same one-minute rule) and opens the code step. "Use a code" for such an address works too, but Supabase deliberately clears the unconfirmed password there; afterwards the rider signs in with codes or sets a password with Forgot password.
  - Saving the password needs the hosted project's "require current password" setting to stay off; with it on, the save is refused and the rider sees the toast.
  - Tests: `src/lib/api/auth.test.ts`, `src/screens/SignInScreen.test.tsx` and `e2e/repeatSignUp.spec.ts`, which checks that the whole screen after "Create account" is identical, digits aside, for a new, a confirmed and an unconfirmed address.
  - Unconfirmed sign-ups left for 7 days are deleted by a nightly job (see Abandoned sign-ups below).
- Forgot password never reveals an account either (RK-023). Supabase answers an address with no account with OK and sends nothing. It refuses (429 `over_email_send_rate_limit`) only an address it is really emailing: one emailed under a minute ago, or any while the project's hourly email limit is used up (both are checked while sending).
  - `sendPasswordResetCode` answers both refusals like a sent code: the reset step opens with the full 60-second countdown, never Supabase's number, and "Send a new code" says "New code sent.". Within the minute the last code still works.
  - The step's hint says a code goes only to an email with an account and suggests trying again later; that also covers a rider whose code the hourly limit held back.
  - Failures that come before Supabase looks up the address (an invalid address, the per-IP request limit, no connection) are the same for every address and are shown.
  - Supabase's own API still answers differently; no app can change that.
  - "Use a code" needs none of this: Supabase emails a code to every address (creating the account if needed), so its limits apply alike, apart from an address someone else emailed in the last minute.
  - `e2e/resetPrivacy.spec.ts` compares the whole reset step for an address with no account and for both refusals.
- Known limitation, kept on purpose (decided 4 Dec 2026): while the project's hourly email limit is used up, sign-up shows "Too many tries" to a new or unconfirmed address, but a confirmed address (which Supabase never emails) still gets the code step. During that time the difference reveals a confirmed account. Answering it like a sent code, as Forgot password does, would leave a real new rider on a code step with no code coming; a clear "Too many tries" is better for them. To make it rarer, the hourly limit is raised when we move to our own domain and email provider (decision D9 in PROJECT_PLAN.md, M6).
- Landing rule: the start screen shows someone neither signed in nor a guest the intro (`/welcome`, RK-029) on this device's first launch, and Sign in after that. Skip or Get started marks the intro seen (`roadkin.introSeen`, on the device only: it comes before there is an account) and replaces it with Sign in. "Continue as guest" is remembered (`roadkin.guest`); other addresses open directly; signing out returns to Sign in.
- Sign out: `scope: 'local'` (this device, works offline) or `'global'` (all devices; others end within the access-token lifetime, 1 hour).
- Tests never reach the real project: unit tests mock `src/lib/api/auth.ts`; e2e runs against a made-up Supabase address whose Auth API Playwright answers (`e2e/supabaseMock.ts`).

**App shell and Settings** (M3.1, RK-163; `src/app/paths.ts`, `src/app/router.tsx`, `src/components/screen/`, `src/features/settings/`):
- Tabs: Home `/` · Quest `/quest` · Ride `/ride` · Map `/map` · Apex `/apex`. Every address lives in `paths.ts`; no other file spells one.
- Moved addresses (bookmarks, the screen an installed app reopens, links in old messages) redirect with `replace`, so Back never returns to them: `movedPaths` in `paths.ts` (`/ride-out` and `/adventure` → `/ride`, `/weather` → `/`, `/garage/kin` → `/friends`, `/garage/profile` → `/settings/profile`, `/garage/delete-account` → `/settings/delete-account`). Unknown addresses go Home. A moved address stays in `movedPaths` for at least one release.
- Screen frames (`src/components/screen/`): `TabScreen` (the five tabs: the title in the first row, no Back), `SubScreen` (Back, with the screen to fall back to when it was opened directly, then the title), `SoonCard` (what a tab will hold; nothing on it can be tapped), `RowList`, `RowLink` and `InfoRow`.
- Settings › Account and profile (`/settings/account`): the profile card, Login (Email, Google or both, from the session's `app_metadata.providers`, and the email), Password, Sign out (this phone or all devices), Delete account.
- Password change (`/settings/password`): Forgot password while signed in. `sendPasswordResetCode(email)` (the same one-minute rule and answers), then `resetPassword` (`verifyOtp` type `recovery`, then `updateUser`). The code proves the rider still has the mailbox, so someone holding an unlocked phone can't change the password. A rider who signs in only with Google sets a first password this way and can then sign in with the email too.
- Settings › Privacy (`/settings/privacy`): My profile (`profile_visibility`), My quests and badges (`quest_progress_visibility`: nobody, friends or everyone; `verified` shows as friends until R2) and Who can find me (`findable_by`). Each opens its own choice screen, which saves on the tap (`savePrivacy`: an update of that one column) and goes back to the saved choice, with the reason, if the save fails. Offline the choices are dimmed. `location_visibility` isn't shown (D39).
- Settings › Units and language: the app language (as on Sign in). Settings › About: `__APP_VERSION__` (package.json's `version`, raised once per milestone, 0.3.0 for M3, and in its last number when a release within a milestone should be told apart, 0.3.1 for the one-tap update test) and `__APP_BUILD__` (the last commit that changed the app, 7 characters; empty in local builds; App updates in §7), set by Vite's `define`, then the licences. The live test reads the build there to know the phone runs the new version.
- Tests: `src/screens/SettingsScreen.test.tsx`, `src/components/shell/AppShell.test.tsx`, `e2e/shell.spec.ts` (tabs, redirects), `e2e/screens.spec.ts` and `e2e/signedInScreens.spec.ts` (every screen in every language).

**Profile** (M1.4, @handle M3.1; `src/lib/api/profile.ts`, `src/lib/image/avatarImage.ts`, `src/features/profile/`, Settings › Account and profile › Edit profile at `/settings/profile`):
- The rider chooses a JPEG, PNG, WebP or HEIC photo (where the browser can open it) of up to 20 MB. The app turns it the right way up (EXIF orientation), centre-crops it, makes it 512 × 512 and saves it again as WebP, or JPEG where the browser can't make WebP (Safari). Saving again keeps only the pixels: no EXIF, GPS or camera details leave the phone. Storage enforces size and type; only the app removes metadata, so a hand-made upload could keep it, but only in that rider's own photo. Bike photos (M4) use the same pipeline at up to 1600 px on the long side, not cropped.
- Save: delete leftovers in the rider's folder (except the current photo), upload the new photo under a new name (`avatar-<milliseconds>`, kept in caches for a year), point `avatar_path` at it, then delete the old file. If the profile save fails, the new file is deleted again. Remove photo empties `avatar_path`, then deletes the file.
- Photos load with the rider's session (`download`), never as signed links that anyone holding them could open; each name is loaded once per visit.
- Fuel range is private (owner only, through `my_profile()`); the field and the column go in M4. The location setting stays in the database, unused and not shown (D39), until location sharing arrives (Native); SOS always sends the location to the people it alerts.
- @handle (M3.1, RK-156): Edit profile shows it after an `@`. The app lower-cases it, drops a leading `@` and checks the format, then calls `set_handle()` before it saves anything else, so a refused handle (taken, reserved, changed under 30 days ago) saves nothing and its field gets the focus. The generated `rider_…` handle can be replaced at any time; after that the field is read only for 30 days and says from which date it can change. The profile card shows the @handle under the name.
- Who sees the profile is chosen in Settings › Privacy since M3.1; Edit profile updates only the photo, name, motorcycle and fuel range.
- E2E tests answer REST and Storage with the same rules (`e2e/profileMock.ts`) and check the uploaded bytes: 512 × 512, right way up, no EXIF or GPS.

**Kin** (M2.1, RK-155; `src/lib/api/kin.ts`, `src/features/kin/`, Home › Friends at `/friends` since M3.1, the old `/garage/kin` redirects; called Friends on screen since M3.2, D12):
- Invite a rider: "Create an invite" shows the code once (`K7QM-4XPA`), when it expires and a warning that anyone with it can become Kin; Share invite (the phone's share sheet, with the link and the code) and Copy link. The link is `<app root>#kin=<code>` (Links that leave the app, below).
- Got a code? The field takes any case, dashes and spaces; a code of the wrong shape is caught in the app and never sent (it would use up a try).
- Answering: the app looks the code up once (`peek_kin_invite`; never twice, even when React runs effects twice in development) and shows "<name> invited you to be Kin" with Add as Kin and Not now, or why the code doesn't work.
- An opened link (`src/features/kin/pendingKin.ts`): the code is taken from the address before the router starts and kept in `sessionStorage` (`roadkin.pendingKin`); `PendingKinRedirect` (in the shell) sends the rider to Home › Friends once signed in (after Sign in has sent them Home), and a guest once to be asked to sign in. Once per code and state, so the rest of the app stays usable. Answering, Not now or OK forgets the code.
- My Kin: photo, name, motorcycle, "Kin since"; Remove needs a second tap and ends the link for both.
- Tests: `src/features/kin/*.test.ts`, `src/lib/api/kin.test.ts`, `src/screens/KinScreen.test.tsx`, `e2e/kin.spec.ts` (with `e2e/kinMock.ts`; it also checks that no code is ever in an address sent to Supabase).

**Friends** (planned, M3; the Kin requests database built in M2.4; team feedback 5 Dec 2026, decisions O–W in PROJECT_PLAN.md M2, D12 and D13): mutual, like friends on Facebook or LinkedIn, not a one-way follow, because friends see friends-only rides.
- Home › Friends (`/friends`) has four parts: **My friends**, **Requests** (incoming with Accept / Decline, outgoing with Withdraw; a badge with the incoming count on the Home entry and here), **Find** (search by name or @handle, "Riders you've ridden with", and "Got a code?" for invites) and **My QR** (the rider's QR and @handle, Share my link, Scan a QR, Reset my link).
- One tap sends a request from search, a rider's profile, a ride's rider list, a suggestion or a scanned QR. The button then reads "Requested"; for a rider who asked you it reads "Accept".
- Decline is silent: the card just goes away. "Decline and block" sits next to it.
- A rider profile screen (name, @handle, photo, bikes and badges as the rider's settings allow, the friend button, and Block and Report in a menu) opens from search, ride lists, requests, challenges and links.
- Links: the personal link is `<app root>#rider=<token>` (in the fragment, like Kin codes), and the QR encodes it. Invite links stay `#kin=<code>` and open as an incoming request.
- Scanning uses the camera in the app (getUserMedia), with a small QR library, since Safari has no BarcodeDetector. No phone contacts are ever read.
- Ask once (D13): after the first sign-in, and once for every rider who has `find_me_asked_at` empty, a two-step card: "Pick your @handle", then "Can riders find you by name?" with **Yes, find me by name** and **Only by my @handle or QR** as equal buttons, nothing pre-selected. Yes sets `findable_by = 'everyone'`; the other button or closing the card keeps `link`. Either way `find_me_asked_at` is set. Settings › Privacy › Who can find me changes it later.
- Settings: the @handle in Account and profile › Edit profile and Privacy › Who can find me (both built in M3.1); Privacy › Blocked users, with Unblock (task 3).
- Realtime: incoming requests arrive live (`postgres_changes` on `kin_requests`, which the recipient's select rule allows). Push comes in M6.

**Ride-outs** (M2; tables and reads built in M2.2, writes in M2.3, the app planned in M5 on the Ride tab; decisions in PROJECT_PLAN.md M2):
- No rider location is stored and nothing is tracked. The meeting point is a pin the leader drops on the map picker; the app offers no "my location" preset, and a pin within about 300 m of the phone's current position gets a "meet at a public place" hint (checked on the phone only).
- Reads (M2.2). All but the preview run with the reader's own rights, so the read rules in §5 decide what they return; each ride comes as a `public.ride_out_card` (leader's name, photo and bike, destination, time, pace, `max_riders`, `rider_count` = joined riders + the leader, note, visibility, status, approximate area, `distance_km`, `my_role`, and the meeting name and point, null unless the reader leads or has joined; planned: `kind`, `returns_at`):
  - `nearby_ride_outs(lat, lng, radius_km)`: the feed (below).
  - `ride_out(ride_id, lat?, lng?)`: one ride's page; no row when the reader can't see it.
  - `my_ride_outs()`: rides the reader leads (past and cancelled too, for "Ride again") and rides they asked to join.
  - `ride_out_members(ride_id)`: the member rows the reader may see (§5), with name, photo and bike. "+N riders" is `rider_count` − 1 − the joined rows shown.
  - `public_ride_out(ride_id)`: for signed-out visitors (§5).
- Feed: `nearby_ride_outs(lat, lng, radius_km)` (radius 1–100 km, default 50) returns open ride-outs that depart in the future or left under 30 min ago, not the reader's own: rides led by the reader's Kin first (wherever they meet), then others whose `meeting_area` is in the radius, by departure; at most 100. The app rounds its position to about 1 km and sends it in the request body (supabase-js `rpc` posts), so it never appears in logged request addresses; the server doesn't store it.
- Non-members see destination, time, pace, size, learner tag, note, leader and "≈ N km away" measured from `meeting_area` in whole km; never `meeting_name` or the point, through any function. Measuring from the exact point would let anyone find it by searching from several made-up positions. The note field warns not to put the address there.
- Members get the meeting name and point and a Directions link that opens the phone's maps app with the coordinates (no API key). A plan change (time or meeting point) shows "Plan changed" until the rider taps "Got it"; the leader sees who has.
- Realtime (`postgres_changes`, which applies RLS per subscriber) carries member rows, ride status and meeting point changes. Push notifications come in M6.
- Lifecycle: out of the feed 30 min after departure, at once when cancelled; members see it until 12 h after departure; a nightly `pg_cron` job deletes ride-outs (members and meeting point with them) 30 days after departure or cancellation. Deleting the leader's account deletes their ride-outs.
- Ride tab (planned, M5): Plan a ride opens the form with Short or Long chosen (Random from M11); bike for today is asked when posting or joining, and skipped with one bike.

**Links that leave the app** (ride-out shares, Kin invites, personal rider links from M3; M2). A personal link (`#rider=<token>`) follows the same rules as `#kin=<code>`:
- GitHub Pages has no SPA fallback, so a deep link like `/roadkin/ride-out/<id>` is served from `404.html` with HTTP status 404. The app opens, but WhatsApp, Telegram and X may show no preview or treat the link as broken. Shared links therefore point at the app's root, which answers 200: `https://johnnybravo72.github.io/roadkin/?ride=<id>` and `https://johnnybravo72.github.io/roadkin/#kin=<code>`.
- The Kin code goes after `#` because it is a secret: browsers never send the fragment, so it doesn't reach GitHub's servers or the preview bots that fetch the link. The ride id isn't a secret (only `everyone` rides carry a link), so a query parameter is fine.
- At start-up the app reads `ride` / `kin`, keeps it in `sessionStorage` through intro and sign-in (Google's redirect returns to the same tab), removes it from the address and then opens the ride or the "Accept Kin" step. `authRedirect.ts` must leave `#kin=` alone (it only rewrites Supabase's `error` parameters).
- Previews are the same for every link: `index.html` carries generic Open Graph tags (title, description, logo image as an absolute URL). Per-ride previews would need a server that renders HTML; GitHub Pages is static, and Supabase Edge Functions don't serve HTML pages on the project's own domain. Generic previews also tell the preview services nothing about the ride.
- An installed iPhone app doesn't open links (they open in Safari), so every Kin invite also shows its code (8 characters from an alphabet without look-alikes, shown as `K7QM-4XPA`) to type in Friends › Find › Got a code?.
- Completion cards (M9) and ride-out cards carry no location of the rider's home or of the exact meeting point.

**Account deletion** (M1.5, RK-027; Edge Function `supabase/functions/delete-account/`, migration `*_account_deletion.sql`, `src/lib/api/account.ts`, Settings › Account and profile › Delete account at `/settings/delete-account` since M3.1):
- The rider confirms by typing a word (EN `DELETE`, LV `DZĒST`, RU `УДАЛИТЬ`; capitals and accents don't matter), not by signing in again: Google riders have no password. The red button works only once the word is typed and the phone is online.
- The app calls the function with the rider's session token and `{"confirm": "delete my account"}`. The function takes the rider from the token (`auth.getUser`), never from the request, so only the signed-in rider can delete, and only themselves. Gateway JWT checking is off for this function (`supabase/config.jsonc`, deploy with `--no-verify-jwt`) because it checks the session itself. Only the app's own sites pass CORS (GitHub Pages, `localhost:5173` and `:4173`).
- With the service role key Supabase gives every Edge Function (`SUPABASE_SERVICE_ROLE_KEY`, never in the repo or the app), it:
  1. lists every Storage file of the rider in every bucket (`public.rider_storage_objects(rider)`: owner or `<rider id>/` folder; service role only) and deletes them through the Storage API in batches of 100. Deleting the rows in SQL would leave the stored bytes behind. If this fails, it stops: the account stays and the rider can try again;
  2. deletes the auth user, which takes their sessions and identities and, through `on delete cascade`, the profile and every row that hangs off it (bikes, rides, quest runs, check-ins, points, badges, emergency contacts, SOS events, push subscriptions, notification settings and inbox, support requests);
  3. lists and deletes the rider's files once more, for one added in the meantime.
- Rule for every table: a reference to `auth.users` or `profiles` is `on delete cascade` (or `set null` where a shared record stays without the rider: road reports, reports the rider filed, reward redemptions, audit log entries). The pgTAP test `supabase/tests/account_deletion.test.sql` fails CI otherwise.
- The screen's list of what goes is updated as new data arrives (from M4 it names bikes and their photos instead of "motorcycle and fuel range").
- After deletion the rider's last access token works until it expires (up to an hour), but finds nothing: no profile row, and the photo upload rule also needs the profile.
- The app then signs out locally, forgets the photos it kept (and, from M6, the medical info on this phone) and opens Sign in. If the function says the session is no longer valid (401: for example the account was deleted but the answer was lost), the app signs out too.
- Logs hold error codes only, never the rider's id, token or file names. A file left by a failed final sweep sits in a folder whose id no account has; such folders can be found by comparing with `auth.users`.
- What stays: Supabase's own logs (API, auth) and backups, until they expire under Supabase's retention. The auth audit log isn't written to the database on this project. The privacy policy (M12) must say so.
- Tests: Vitest runs the handler with a fake client (`handler.test.ts`); `deno check` in CI checks the Deno entry; e2e answers the function in Playwright (`e2e/deleteAccountMock.ts`).

**Abandoned sign-ups** (M1.7, RK-154; migration `*_abandoned_sign_up_cleanup.sql`, tests `supabase/tests/abandoned_sign_ups.test.sql`):
- Supabase's built-in `pg_cron` runs `private.delete_abandoned_sign_ups()` every night at 03:17 UTC (job `delete-abandoned-sign-ups`). It deletes an account only if all of these hold:
  - its email was never confirmed and no phone was ever confirmed;
  - it has never signed in;
  - its latest sign-up is more than 7 days old (the later of `created_at` and `confirmation_sent_at`: signing up again reuses the account and restarts the 7 days, so nobody loses it while typing a fresh code);
  - its only sign-in identity is email (never Google, or any provider added later);
  - it isn't invited, SSO or anonymous;
  - it owns no Storage file (`public.rider_storage_objects`; an unconfirmed account can't upload, so this is a safety net: deleting it in SQL would leave the stored bytes behind).
- Deleting the auth user takes its identities, codes and empty profile with it (`on delete cascade`). Signing up again later starts a new account.
- The function runs with its owner's rights (`postgres`, which owns the job); riders, visitors and the service role can't run it. Nothing personal is logged: pg_cron's run history keeps only the command and its status.
- A second job, `trim-cron-history` (03:47 UTC), deletes pg_cron run history older than 30 days.
- Check on the hosted project: `select jobname, schedule, active from cron.job` and `select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5`.
- The privacy policy (M12) must say so.

**Garage and service reminders** (planned, M4 and M7):
- Garage (Home › Garage) lists the bikes; the latest added comes first. Adding a bike asks manufacturer, model, type (icon grid), cc, the odometer now, and optionally the last service (date and km) and the interval (km and months, prefilled 6 000 km / 12 months, which the rider changes).
- The Home Garage card shows the cover photo, the bike, its status and "Next service: in about 1 200 km or by 14 May" from `bike_status`. "Soon" is gold, "due" is gold with a warning icon (never red: red is for emergencies).
- The estimate only counts recorded rides, so the app asks "Is the odometer still about 12 480 km?" after 30 days or 1 000 km since the last reading, and when that bike is picked for today. "Yes" stores the estimate as a reading; a different number stores that.
- Bike for today: when Record starts or a ride-out is posted or joined, a sheet lists the bikes (skipped with one); the choice is stored on the ride and becomes the bike shown on the Ride button (D17).

**Record** (planned, M7; D22, D23):
- Record keeps the screen on (Screen Wake Lock; supported in installed iPhone apps since iOS 18.4) and reads `watchPosition` while the app is open. A phone that locks or switches app stops recording; the app says so on start ("Keep RoadKin open on your mount") and marks the gap. Background recording needs the Native build.
- Points are kept on the phone (IndexedDB) while recording and simplified (about 25 m apart) before upload, so a dropped connection loses nothing. `finish_ride` computes the distance on the server.
- The screen shows distance and time, never speed. The ride page shows the route for 30 days, then the totals; friends see it only as Privacy › My rides allows, without its first and last 500 m when Hide ride start and end is on (the default).
- Settings › Ride and recording (RK-213), kept on the phone: auto-pause when stopped (on: no points are kept while the phone hasn't moved 20 m for a minute), stop recording (manually, or after 30 minutes without moving), keep screen on (on; off warns that recording stops when the screen locks), battery saving (off: a black screen with only distance and time, and fewer GPS reads where the browser allows it).
- `start_ride` sets `notification_prefs.riding_until`; while it is set, only safety alerts push (RK-123) and road report alerts are checked in the app (Map reports, below).

**Quest check-in** (planned, M9):
1. The rider opens the checkpoint and taps Check in. The app opens the in-app camera (getUserMedia live viewfinder; no file input, so no gallery) with the checkpoint's photo rule on screen.
2. On the shot, the app takes a fresh GPS fix (high accuracy) and calls `start_checkin(checkpoint, lat, lng, accuracy)`. The server checks: the quest is published and the run active (or starts it), order if the quest requires it, accuracy ≤ 50 m, `ST_DWithin(checkpoint.location, point, radius_m)`, the try limit and travel plausibility since the rider's previous check-in (§9). Answers: `ok` (with the check-in id and `photo_due_by`), `too_far` (with the distance, so the app can say "You're 340 m away"), `poor_accuracy`, `out_of_order`, `already`, `too_many_tries` or `closed`. Only the distance and accuracy are stored.
3. The app re-encodes the photo (up to 1600 px, WebP or JPEG; no EXIF, GPS or camera data) and uploads it as `<rider id>/<check-in id>.webp` before `photo_due_by` (10 minutes). Storage refuses any other name, time or rider.
4. `finish_checkin(checkin)` marks it done if the photo is there (`photo_missing`, `expired` otherwise). The Edge Function `checkin-photo` (called by a database webhook on the upload) checks the file is a real WebP or JPEG without metadata, computes a perceptual hash and calls the service-only `private.set_checkin_hash`, which compares it with the rider's other photos and with other riders' photos at the same checkpoint and sets flags.
5. `private.try_complete_run(run)` runs after both steps. When every checkpoint is done and every photo has its hash: no flags → the run completes, points go to the ledger, badges are checked, challenge members see it; flags → `review = 'pending'`, the rider sees "Checking your photos", and a moderator decides (approve: points; reject: no points, reason shown).
6. Offline at the checkpoint: the photo and the GPS fix wait on the phone, but the server check still needs a connection within 10 minutes of the fix; after that the rider checks in again.

**Completion card** (planned, M9): drawn on the phone (canvas) from the rider's own check-in photos, never stored on the server: story 1080×1920 and post 1080×1350, with the quest name, date, checkpoints, points and the RoadKin mark; no map, no coordinates. Share uses the system share sheet with the image file (`navigator.share({ files })`); Download saves it. Texts in the rider's language.

**Points and badges** (planned, M9–M10): earned only through `private.award_points` (quest completed, challenge finished in time, official challenge reached, badge with points), each once (unique key) and within the daily cap; above the cap the rider sees "Daily limit reached: the rest isn't counted". Progress and Awards shows the balance, this season's points, history (with notes for reversals) and badges; the points rules page carries the terms (D27).

**Challenges** (planned, M10): a friend challenge is created from a quest: pick friends (never blocked, at most 10), a deadline; invitees accept or decline (push). The progress list shows checkpoints done per member, in alphabetical order, not by time. Everyone who completes the quest before the deadline gets the same bonus (at most 3 friend-challenge bonuses a week). Official challenges show a progress bar; joining is one tap.

**Admin** (planned, M8): `/admin` is loaded only for staff (`my_staff_role()`). Signing in to it asks for the TOTP code (Supabase MFA, `aal2`); a staff member without a factor enrols one first. Screens: Quests (list, editor with map and GPX import, checkpoints, photo rules, points, publish, copy as new version), Themes, Partners, Badges, Official challenges, Review (flagged check-ins with photos side by side with their near-duplicates; reports), Points (adjust with a note), Audit log (filter by table and person). Desktop-friendly; works on a phone.

**Map reports** (planned, M11): + Accident and + Observation are one tap each, then a subtype chip; the report uses the current position (accuracy ≤ 100 m) and is confirmed with a toast. An accident report also shows "Someone hurt? Call 112". Reports show as pins with their age; tapping one offers Still there / Gone. The reporter is never shown.
- Alerts while riding (RK-215): while a recording is in progress and Notifications › Safety › Accidents and road reports is on, the app fetches active accident and hazard reports around the phone every few minutes (the position goes in the request body, rounded to about 1 km, and isn't stored) and shows a short banner with a sound for a new one within 5 km. No push and no server-side tracking: nothing runs when the app isn't recording. No radar or speed-camera kind exists to alert about (D30).

**SOS** (planned, M6; replaces the old draft): the hold-to-open pill opens the SOS sheet.
1. **Where**: the current position with its accuracy and Plus Code (Copy), refreshed while the sheet is open.
2. **What happened**: Accident · Breakdown · Out of fuel · Other. Accident sets `someone_hurt`; Other asks "Is anyone hurt?".
3. **Request help**:
   - Urgent (accident or someone hurt): **Call 112** first and largest, then "Also alert my people": every group switched on in Who receives my SOS (emergency contacts, friends, riders nearby; D19). Wording says emergency.
   - Not urgent (breakdown, out of fuel, other): **Ask for help** (friends and riders nearby, as switched on; "Also tell my emergency contacts" unticked), plus "Nearest bike service" or fuel from the map (M11). Wording says help request, never emergency.
   - Before sending, the sheet names who will get it ("Your 12 friends and riders nearby"); a group switched off is not listed.
   - Call 112 stays visible in every state, also after sending.
4. **For whoever helps you**: the medical info kept on this phone (blood type, notes; D35), the emergency contacts with a call button each, and a reminder that the phone's own Medical ID works on a locked screen. Read from the phone's storage only; never sent with the request.
- `request_help` stores the event; a database webhook calls the Edge Function `sos-dispatch`, which picks recipients from the event's `to_*` flags (friends; helpers seen in the last 2 hours within 25 km, not blocked either way, at most 20 nearest, only for senders whose account is at least 7 days old and has a photo; emergency contacts), sends web push and in-app alerts, emails emergency contacts in their language with a map link and the Plus Code, and writes `sos_recipients`.
- "Text my contacts" opens the phone's own SMS app (`sms:` link) with the emergency contacts' numbers and a prefilled message with a map link; nothing goes through our servers. A contact with only a phone number hears nothing unless the rider taps it (D21); the contact form says so.
- The sender sees answers live ("Jānis is coming, about 15 min"). "I'm OK" ends the event and tells everyone alerted.
- Helpers see the sender's name, photo and bike, the category and the distance; the exact point after "I can help". Block and Report sit on that screen.

## 7. Hosting and deploy
- `main` branch → Action builds with Vite (`base` set to the repo name for Pages) → deploys to GitHub Pages.
- **App updates** (M3.5; `src/pwa/`, `scripts/buildStamp.ts`): the service worker never replaces the running app by itself (an SOS may be open). The browser looks for a new `sw.js` only when the app really starts, so the app also asks (`registration.update()`) when it comes to the front, when it comes back online and every hour while open, at most once a minute (`watchForUpdates.ts`). Once the new version has downloaded, "A new version of RoadKin is ready" offers Reload; Later hides it until the next start. GitHub Pages caches `sw.js` for 10 minutes (`Cache-Control: max-age=600`), so a deploy reaches phones within about 10 minutes.
- The build is stamped with the last commit that changed the app (`src` without unit tests, `public`, `index.html`, the package and Vite files), not the newest one; CI checks out the whole history for it. A push that changes only docs, e2e tests, the database or CI builds a byte-identical app, so `sw.js` stays the same and nobody is offered an update.
- Deep links work on Pages through a `404.html` copy of `index.html` (`vite.config.ts`), but they answer HTTP 404. Links meant to leave the app (shares, invites) use the root with a parameter instead (§6, Links that leave the app).
- Maps (from M2): MapLibre GL JS with OpenFreeMap tiles (free, no account, no key). Every map shows "© OpenStreetMap contributors" linking to https://www.openstreetmap.org/copyright (ODbL) and OpenFreeMap's credit; MapLibre's attribution control stays on and may not be hidden.
- Supabase Auth: Site URL `https://johnnybravo72.github.io/roadkin/`; redirect URLs `https://johnnybravo72.github.io/roadkin/**` and `http://localhost:5173/**` (only Google redirects; email uses codes). Google Cloud OAuth client: JavaScript origins `https://johnnybravo72.github.io` and `http://localhost:5173`, redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`. MFA (TOTP) on for staff from M8.
- Email: custom SMTP through a dedicated project Gmail account (interim, decision D9 in PROJECT_PLAN.md; the app password is stored only in Supabase). Replace with our own domain and Brevo or Resend in M6 (SOS emails need it).
- Push (M6): Web Push with our own VAPID key pair; iPhones get it only in the installed app (iOS 16.4 or later).
- Storage: the free plan holds 1 GB. Photos are re-encoded on the phone (bikes and check-ins about 200–400 KB). Move to Pro (D8) before the beta, or earlier if Storage passes 700 MB.
- Migrations: run `npx supabase db push --remote` manually during R1 (Supabase CLI 3 targets the local database without `--remote`), after CI's database tests pass; automate in CI later.

## 8. Testing
- Vitest: geo helpers (distance, Plus Code: test against official vectors, e.g. 47.365590, 8.524997 → `8FVC9G8F+6X`), track simplification, service estimate maths, the completion card layout, i18n completeness (same keys, placeholders and plural forms in every language; `{{count}}` only in plural keys), and an offline font for every character of every language file (`src/styles/fonts.test.ts`).
- Playwright (iPhone 13 viewport): sign up → post ride-out → second user joins; quest check-in with mocked geolocation inside and outside 200 m and a fake camera stream; SOS per category (Call 112 first only when urgent). Every screen, signed out (`screens.spec.ts`) and signed in (`signedInScreens.spec.ts`), in every language: no sideways scroll, every word of headings and buttons whole (`expectWordsFit`), 44 px touch targets, also before the web fonts load. On a short phone (375×667) nothing hides behind the tab bar (`expectNothingBehindTabBar`).
- SQL: pgTAP tests for RLS and triggers in `supabase/tests/` (user A cannot read user B's hidden data). For admin-managed tables: a rider, a moderator, an admin at `aal1` and an admin at `aal2`. For the ledger: no update or delete gets through, points come once, the cap holds. CI's "Database tests" job applies the migrations to a throwaway Postgres on the runner and runs them on every push; locally `npm run test:db` (needs Docker and `npx supabase db start`).
- Live tests on two real phones at the end of M3, M5, M6, M7 and M9 (friends, ride-out, SOS, recording, check-in).

## 9. Anti-cheat (points)
Points have no value to spend in R1 (PROJECT_PLAN.md §6), so R1 aims to make cheating slow and visible, and to collect the evidence that R3 will need.

| Threat | R1 | R3 (before spending) and Native |
|---|---|---|
| Fake GPS position (browser extensions, emulators, mock-location apps) | Server-side 200 m and accuracy ≤ 50 m; travel plausibility between a rider's check-ins (two check-ins further apart than a motorcycle could ride in the time between them are flagged `travel`) and inside recorded tracks (jumps dropped and flagged); try limits | Mock-location detection on Android, Play Integrity / App Attest (Native) |
| Photo not taken there (gallery, screenshots, old photos) | In-app camera only (no file input); the photo slot opens with the GPS check and closes after 10 minutes; Storage accepts one name per check-in; files with EXIF or XMP are refused | Admin review of every check-in behind a high-value redemption |
| Reused photo (own or someone else's) | Perceptual hash compared with the rider's photos and with others' at the same checkpoint (flags `duplicate_own`, `duplicate_other`) | Same |
| Photographing a screen or a printout | Not detectable automatically; the photo rule asks for the bike in the shot; flagged quests are looked at by a person | Review before high-value rewards |
| Farming (repeating, many friend challenges, several accounts) | One run per quest; earning kinds unique per source; daily cap; 3 challenge bonuses a week; challenges only with accepted friends | Verified phone to redeem; account at least 30 days old; points spendable 7 days after earning; one redemption per reward |
| Speed-based gains | None possible: nothing is timed or ranked by time; recorded rides store no speed | — |
| A compromised admin account | MFA required for every admin write; audit log; staff granted only by SQL | Two-person review for large adjustments (proposal) |

Flags never take points silently: a flagged quest waits for review, and a rejection writes a `reversal` with a note the rider sees.

## 10. Later: native build
Capacitor wraps the same React build for iOS/Android when we need background location (recording with the screen off, live location), reliable push, crash detection (accelerometer), turn-by-turn voice, offline maps and device attestation (story IDs tagged **Native** in `FEATURES.md`).
