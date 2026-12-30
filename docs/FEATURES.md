# RoadKin feature backlog

Source: `RoadKin_update.xlsx` (153 user stories, RK-001…RK-153); stories found during the build continue from RK-154; the replan of 5 Dec 2026 added RK-163…RK-206 (structure sketch) and RK-207…RK-219 (Settings sketch); the replan of 8 Dec 2026 added RK-220…RK-248 (the newer prototype); RK-249 came from M5 task 4's live test on 16 Dec 2026 (D73), RK-250 from M5 task 5 the same day (D74), RK-251 from M5 task 6 on 17 Dec 2026. IDs are stable: refer to them in commits, issues and Claude Code prompts (e.g. "implement RK-021"). A removed story keeps its ID and row, so old commits still make sense.

**Release key** (relabelled 5 Dec 2026: the old R2 Touring is now R4; the old R3 Business is now R3 Rewards and partners)

- **R1 First release**: five tabs, friends, groups and chat, garage with a main bike, ride-outs, recording with rings and a year calendar, quests with photo check-ins, points, badges and levels, admin, Pitstop, route library, map reports and layers, SOS.
- **R2 Community**: own quests, riders' routes and route challenges, trends, weather, "Plan my free day", Top bikers, helpers nearby, ride-out chat, comments, phone verification, partner offers.
- **R3 Rewards and partners**: spending points, partner prizes and rewards, Premium pass, payments, partner self-service.
- **R4 Touring**: long-ride planner, country rules, trip preparation, trusted-person check-ins.
- **Native**: needs the app-store (Capacitor) build: background GPS, crash detection, turn-by-turn voice, offline maps.
- **Later**: "Could" priority, parked.
- **Won't**: decided against; the reason is in the row.
- **Removed**: no longer wanted, or merged into another story.

"Friends" is what the app calls Kin from M3 (decision D12 in PROJECT_PLAN.md); code and database keep `kin`.

"Pitstop" is the fifth tab, called Apex until M3 task 6 on 8 Dec 2026 (decision D40).

## Changes on 8 Dec 2026 (second replan, approved)
The team's newer prototype (kept locally, git-ignored) becomes the target; plan and reasons in PROJECT_PLAN.md §2 and §3, decisions D40–D61 in §10.

- **Added**: RK-220 (main bike), RK-221 (service items), RK-222…RK-225 (group admins, reports, leaving, moderation), RK-226 (ride-out chat, R2), RK-227 (rings), RK-228 (year calendar), RK-229 (levels, D29), RK-230 (limited editions), RK-231 (theme of the day, R2), RK-232 (trends, R2), RK-233 (riders' own routes, R2), RK-234 (route challenges, R2), RK-235 ("Plan my free day", R2), RK-236 (riding weather, R2), RK-237 (bike evacuation), RK-238 (partner prizes, R3), RK-239 (16 or older), RK-240 (service date in the calendar, Later), RK-241 (ride-out picture card, R2), RK-242 (battery saving, R2), RK-243 (duplicate photos, R3), RK-244 (AI planner, Later). On approval: RK-245 (off-season pause), RK-246 (weekly streaks, R2), RK-247 (direct messages off), RK-248 (riding mode during a joined ride-out, D63).
- **Moved to R1**: RK-204, RK-205, RK-105 (groups and chat), RK-044, RK-045, RK-051, RK-130 (route library), RK-076 (map layers).
- **Moved out of R1 to R2**: RK-104, RK-202 (helpers nearby), RK-215 (road-report alerts while riding). **Up from R3 to R2**: RK-020 (partner offers for everyone).
- **Changed**: RK-163, RK-189, RK-192 (Pitstop and its eight Services), RK-105 (direct messages, friends only), RK-106 and RK-108 (groups and messages too), RK-134 (a random library route), RK-165 (types as in D41), RK-167 (per service item), RK-170 and RK-171 (the main bike), RK-186 (one themed challenge a month), RK-194 and RK-195 (Top routes in R1), RK-205 (group chat; ride-out chat is RK-226), RK-210 (riders nearby from R2), RK-213 (battery saving is RK-242), RK-123 (riding mode, not only recording, D63).

## Changes on 5 Dec 2026 (replan)
Team sketches `docs/inputs/structure-2026-12-05.jpg` and `docs/inputs/settings-2026-12-05.jpg` (kept locally, git-ignored); plan in PROJECT_PLAN.md §2 and §8.

Settings sketch:
- **Added**: RK-207 (hide ride start and end), RK-208 (who sees my rides), RK-209 (who sees my bikes), RK-210 (who receives my SOS), RK-211 (medical info on the phone), RK-212 (notifications inbox), RK-213 (recording settings), RK-214 (report a problem), RK-215 (road report alerts while riding), RK-216 (AI assistant, Later), RK-217 (phone login, R2), RK-218 (smartwatch, Later), RK-219 (GPS unit, Later).
- **Changed**: RK-032 R1 → Native (nothing in R1 shows a rider's location), RK-053 (intercom or headset, in Connected devices), RK-089 (emergency contacts), RK-122 (grouped as in the sketch), RK-123 (only safety alerts while riding, on by default).

Structure sketch:

- **Added**: RK-163…RK-206 (five tabs, ask once, garage and bikes, recording, long rides, quests with photo check-ins, completion card, points, badges, official challenges, admin, Apex, rider reports, SOS categories, helpers, groups and chat, push).
- **Changed**: RK-003 (SOS with categories), RK-005 (repair shops through Apex and the map), RK-012 (now only booking a repair, R3), RK-024 (bikes move to the Garage), RK-088 (Call 112 first only when someone may be hurt), RK-104 (helpers who opted in), RK-105 (chat between friends, R2), RK-109 (recorded rides), RK-134 (Random ride, R1), RK-143 (own quests, R2), RK-147 (messaging part R2), RK-153 (R1, in challenge progress), RK-158 ("friend" request), RK-072 (gaps between fuel stations, no fuel range).
- **Moved to R1**: RK-071, RK-109, RK-110, RK-134, RK-153. **Out of R1**: RK-013, RK-014, RK-015, RK-105 (R2), RK-073 (R4), RK-076 (R2). **Up from Later**: RK-115 (R2), RK-143 (R2), RK-078, RK-129 (R3).
- **Removed**: RK-026 (fuel range; no fuel tank capacity either), RK-081 (merged into RK-168).
- **Won't**: RK-198 (speed-camera and radar warnings).

## Summary

| Release | Must | Should | Could | Total |
|---|---|---|---|---|
| R1 | 53 | 62 | 0 | 115 |
| R2 | 2 | 21 | 2 | 25 |
| R3 | 6 | 9 | 2 | 17 |
| R4 | 19 | 34 | 0 | 53 |
| Native | 3 | 2 | 1 | 6 |
| Later | 0 | 0 | 32 | 32 |
| Won't | — | — | — | 1 |
| Removed | — | — | — | 2 |

## Navigation

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-163 | R1 | Must | Rider | reach Home, Quest, Ride, Map and Pitstop in one tap, with SOS on every app screen | the main things are always one tap away and help is never far | Foundation |

## Account and profile

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-021 | R1 | Must | Touring biker | sign up with my email or Google account | I can start using the app quickly | Foundation |
| RK-022 | R1 | Must | Touring biker | log in and log out | my data stays safe on a shared phone | Foundation |
| RK-023 | R1 | Must | Touring biker | reset my password | I can get back into my account if I forget it | Foundation |
| RK-024 | R1 | Should | Touring biker | add my name and photo to my profile (my bikes live in the Garage, RK-165) | other riders know who I am | Foundation |
| RK-025 | R1 | Must | Touring biker | view and edit my profile | my information stays up to date | Foundation |
| RK-026 | Removed | — | Touring biker | ~~add my motorcycle's fuel range~~ (5 Dec 2026: no fuel range or tank capacity; the column is dropped in M4) | — | — |
| RK-027 | R1 | Must | Touring biker | delete my account and data | I control my personal data | Foundation |
| RK-028 | Later | Could | Touring biker | download a copy of my personal data | I can keep it or move it to another app (until then by email, as Help says; whether the beta needs it is a question for the lawyer) | Foundation |
| RK-154 | R1 | Must | Touring biker | sign up again with my email and get a new code if I never entered the first one | an abandoned sign-up never locks me out of my own email | Foundation |
| RK-239 | R1 | Must | New rider | confirm that I'm 16 or older when I join | the community stays safe and lawful | Foundation |
| RK-217 | R2 | Should | Rider | log in with my phone number | I don't need to remember which email I used | Foundation |

## Settings and payment

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-017 | R1 | Must | Touring biker | use the app in English, Latvian or Russian (Lithuanian and Estonian later) | I understand all rules and alerts clearly | Foundation |
| RK-018 | R3 | Must | Touring biker | buy a 2-week Premium pass for €5–7 | I only pay when I travel and stay within my trip budget | 1. Define (1.3) |
| RK-029 | R1 | Should | New rider | see a short intro to the main features on first launch | I understand what the app can do | Foundation |
| RK-030 | Later | Could | Touring biker | choose kilometres or miles | distances look familiar to me | Foundation |
| RK-031 | Later | Could | Touring biker | switch between light and dark mode | I can read the screen in sunlight and at night | Foundation |
| RK-117 | R3 | Must | Touring biker | use the free version without paying | I can try the app before buying | Foundation |
| RK-118 | R3 | Must | Touring biker | pay with card, Apple Pay or Google Pay | paying is quick | Foundation |
| RK-119 | R3 | Should | Touring biker | see when my Premium pass ends | I am not surprised when features lock | Foundation |
| RK-120 | R3 | Should | Touring biker | get a receipt by email | I have proof of payment | Foundation |
| RK-121 | Later | Could | Touring biker | get a discount when a friend I invited joins | I am rewarded for recommending the app | 8. Conclude (8.6) |

## Privacy

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-207 | R1 | Must | Rider | have the start and end of my rides hidden from everyone else | nobody learns where I live from my rides | Foundation |
| RK-208 | R1 | Should | Rider | choose whether my friends can see my recorded rides (only me by default) | I share my rides only when I want to | 8. Conclude |
| RK-209 | R1 | Should | Rider | choose who sees my bikes: only me, friends, or everyone who can see my profile | my garage stays private unless I want to show it | Foundation |
| RK-032 | Native | Must | Touring biker | choose who can see my location (when live location exists; SOS always sends it to the people it alerts) | I feel safe using the app | Foundation |

## Friends and community

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-155 | R1 | Must | Rider | invite friends who aren't on RoadKin yet with a link (or code) that brings them my friend request | I can share rides, and later my location and quest progress, only with them | Foundation |
| RK-156 | R1 | Must | Rider | pick a unique @handle that I can change | friends can find me and I can say who I am in one word | Foundation |
| RK-157 | R1 | Must | Rider | choose who can find me: everyone, only people with my link or QR, or nobody | strangers can't find me unless I want them to | Foundation |
| RK-164 | R1 | Must | Rider | be asked once, when I start, whether riders can find me by name | I decide how findable I am before anyone can search for me | Foundation |
| RK-158 | R1 | Must | Rider | send a friend request in one tap from search (by @handle or name), a rider's profile or a ride's rider list | connecting is as easy as on other social apps | Foundation |
| RK-159 | R1 | Should | Rider | show my personal QR code and scan another rider's | we can become friends when we meet in person | Foundation |
| RK-160 | R1 | Must | Rider | see incoming friend requests with a badge, accept or decline them, and withdraw requests I sent | I decide who becomes my friend, and declining is never awkward (the sender isn't told) | Foundation |
| RK-161 | R1 | Should | Rider | see riders I've ridden with as friend suggestions | I can stay in touch with people from a good ride | 8. Conclude |
| RK-162 | R1 | Must | Rider | be protected from request spam by a daily limit and a waiting time before the same rider can ask again | requests stay welcome, not a nuisance | Foundation |
| RK-106 | R1 | Must | Touring biker | block or report a rider (block: M3; report: M7) | I feel safe in the community | Foundation |
| RK-108 | R1 | Must | RoadKin moderator | review reported riders, groups and messages (comments from R2) | the community stays safe | Foundation |
| RK-225 | R1 | Must | RoadKin moderator | delete a reported message, close a group or suspend a rider, giving a reason they can ask to have reviewed | bad behaviour stops and decisions stay fair; SOS still works for a suspended rider | Foundation |
| RK-013 | R2 | Must | Touring biker | verify my profile with my phone number (driving licence later) | other riders can trust me when they need help | 2. Locate (2.6 ★) |
| RK-014 | R2 | Should | Touring biker | see verified riders who are riding nearby if they choose to share it | I know help is close even when I ride solo | 2. Locate (2.6 ★) |
| RK-015 | R2 | Should | Touring biker | rate road sections and stops and read other riders' comments | riders warn each other about difficult roads and good places | 8. Conclude (8.6) |
| RK-107 | Later | Could | Touring biker | share a route link with a friend through WhatsApp | I can invite others to ride it | 8. Conclude (8.6) |

## Groups and chat

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-204 | R1 | Must | Riding group member | create or join a riding group (anyone can join, ask to join, or invite only; D71) and post ride-outs for it | our group rides together regularly without a separate chat app | 1. Define (1.4) |
| RK-205 | R1 | Must | Riding group member | chat with my group | we sort out details like "running 5 min late" | 4. Confirm (4.5) |
| RK-222 | R1 | Must | Group owner or admin | approve requests, remove and ban members, and delete messages | my group stays a good place | Foundation |
| RK-223 | R1 | Must | Riding group member | report a group, a group ride or a message | someone looks at it and stops it | Foundation |
| RK-224 | R1 | Must | Riding group member | leave a group at any time and mute its chat | I'm never stuck in it | Foundation |
| RK-247 | R1 | Must | Rider | turn direct messages off | nobody can write to me unless I want it | Foundation |
| RK-105 | R1 | Should | Rider | send direct messages to a friend (both accepted; nobody else can write to me) | we can arrange a ride or help without swapping phone numbers | 7. Modify (7.5 ★) |
| RK-226 | R2 | Should | Riding companion | chat with the riders on a ride-out I joined | we sort out the ride without a group | 4. Confirm (4.5) |

## Garage and bikes

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-165 | R1 | Must | Rider | add my bikes with manufacturer, model and type (chopper/cruiser, sport/street, dirt/enduro, adventure, naked, touring, scooter…), and their engine size later in Edit bike (D81) | my garage shows what I ride | Foundation |
| RK-166 | R1 | Should | Rider | add photos of each bike | friends see my bikes and I keep them in one place | Foundation |
| RK-220 | R1 | Must | Rider | mark one bike as my main bike | the Ride button, Home and my cards show it | Foundation |
| RK-167 | R1 | Must | Rider | record each bike's odometer and when it was last serviced (date and km) | the app knows when the next service is due | 3. Prepare (3.3) |
| RK-221 | R1 | Should | Rider | keep several service items per bike (chain, oil, brakes…), each with its own interval, and mark them done | I see what is due next, not just "a service" | 3. Prepare (3.3) |
| RK-168 | R1 | Should | Rider | get a warning when a service is due soon, by km or by date, estimated from my odometer and the km I record in the app | I service my bike in time, also before a trip | 3. Prepare (3.3) |
| RK-169 | R1 | Should | Rider | be asked now and then to confirm my odometer | the estimate stays right even when I ride without recording | 3. Prepare (3.3) |
| RK-170 | R1 | Should | Rider | pick which bike I ride today when I start a ride or a ride-out (skipped if I have one; my main bike stays the same) | km and ride cards go to the right bike | 5. Execute |
| RK-171 | R1 | Should | Rider | see my main bike's type on the Ride button | the app feels like mine | Foundation |
| RK-081 | Removed | — | Touring biker | ~~see when my bike next needs servicing before a trip~~ (merged into RK-168) | — | — |
| RK-115 | R2 | Should | Rider | log maintenance I have done | I keep my bike's service history | 3. Prepare (3.3) |
| RK-240 | Later | Could | Rider | add a service date to my phone's calendar | I don't forget it | 3. Prepare (3.3) |
| RK-012 | R3 | Should | Touring biker | book a repair at a partner shop when a service is due or after a trip (the reminder itself is RK-168) | problems get fixed in time | 8. Conclude (8.3 ★) |
| RK-116 | R4 | Should | Touring biker | report a problem I noticed during the trip | I don't forget to fix it | 8. Conclude (8.2) |

## Ride

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-133 | R1 | Must | Daily rider | plan a short (daily) ride in a few taps and post it as a ride-out | I can set off quickly, with others if they want | 1. Define |
| RK-173 | R1 | Should | Rider | plan a long ride (a full day or several days) and post it as a ride-out | friends can join longer rides too | 1. Define |
| RK-241 | R2 | Should | Rider | share a ride-out as a picture card | my post looks good on social media | 1. Define |
| RK-134 | R1 | Should | Daily rider | get a random route from the library within a distance I pick | I can ride somewhere new without planning | 2. Locate |
| RK-235 | R2 | Should | Daily rider | say how much time I have and what I like and get three rides for my free day ("Plan my free day") | a free day turns into a good ride without an hour of planning | 1. Define |
| RK-244 | Later | Could | Daily rider | describe my day in my own words and let an AI plan the ride | planning feels like asking a friend | 1. Define |
| RK-135 | R1 | Should | Daily rider | repeat a saved ride in one tap | I don't set it up again | 5. Execute |
| RK-172 | R1 | Must | Rider | record a ride (distance, time, bike) with the app open on my mount | my km count for badges and service reminders | 6. Monitor |
| RK-109 | R1 | Should | Rider | have my recorded rides saved | I keep my ride history in one place | 8. Conclude (8.5) |
| RK-110 | R1 | Should | Touring biker | view my ride history as a list | I can look back at past rides | Foundation |
| RK-174 | R1 | Should | Rider | see my progress (km this month and season) and my active challenge on the Ride tab | I see what I've done at a glance | 8. Conclude |
| RK-227 | R1 | Should | Rider | set my own km and ride-day goals and see them as rings | I ride more often, without racing anyone (never a goal for time or speed) | 8. Conclude |
| RK-245 | R1 | Should | Rider | pause my goals for the off-season, and never see a missed week as a failure | winter doesn't spoil the fun | 8. Conclude |
| RK-246 | R2 | Should | Rider | see how many weeks in a row I've ridden, with my off-season pause respected | I keep the habit without riding every day | 8. Conclude |
| RK-228 | R1 | Should | Rider | see a calendar of my year with the km of each day | I remember my season | 8. Conclude (8.5) |
| RK-213 | R1 | Should | Rider | set how recording works: auto-pause when I stop, how long a stop ends the recording (30 or 60 minutes; it always ends), keep the screen on | recording fits my phone and my ride | 5. Execute |
| RK-242 | R2 | Should | Rider | switch on battery saving while I record | my phone lasts a long ride | 5. Execute |
| RK-111 | Later | Could | Touring biker | sort my ride history by date or distance | I find a trip quickly | Foundation |
| RK-100 | R1 | Should | Riding companion | confirm meeting arrangements before departure | everyone knows where and when to meet | 4. Confirm (4.5) |
| RK-102 | R1 | Should | Riding companion | set a new meeting point when we get separated | we meet again quickly | 5. Execute (5.6 ★) |
| RK-101 | Native | Should | Riding companion | share my live location with my group | we can find each other | 5. Execute (5.6 ★) |
| RK-098 | R4 | Should | Riding companion | join a trip plan that a friend invited me to | we plan the trip together | 1. Define (1.4) |
| RK-099 | Later | Could | Riding companion | agree on riding rules for the trip, such as rain or night riding | we know what each of us accepts | 1. Define (1.7 ★) |
| RK-103 | Later | Could | Riding companion | see when companions reach the meeting point | I know everyone is safe | 6. Monitor (6.7) |

## Route library

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-051 | R1 | Should | Touring biker | discover routes picked by RoadKin, by kind of road, and ride them | I find new roads worth riding | 1. Define (1.6) |
| RK-130 | R1 | Should | New rider | see learner-friendly routes | I build confidence before longer trips | 1. Define (1.5 ★) |
| RK-044 | R1 | Should | Rider | save a route | I can open it later | Foundation |
| RK-045 | R1 | Should | Rider | view all my saved routes in a list, from Home | I find my routes quickly | Foundation |
| RK-233 | R2 | Should | Experienced rider | add a ride I recorded to the library as a route, with its ends hidden, after a review | other riders enjoy it too | 8. Conclude (8.6) |
| RK-234 | R2 | Should | Rider | challenge friends to ride a library route before a date | we share a road even if we ride on different days | 1. Define |

## Quests and challenges

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-175 | R1 | Must | Rider | follow a quest's set route with its checkpoints on the map | I know where to ride and what to find | 2. Locate |
| RK-176 | R1 | Must | Rider | check in at a checkpoint with a photo I take in the app right there | my quest shows I was really there | 6. Monitor |
| RK-145 | R1 | Should | Solo rider | do a quest on my own and get stamps when I stop | I have a goal for the ride even when nobody can join me | 6. Monitor |
| RK-139 | R1 | Should | Daily rider | pick a short quest I can finish after work | my evening ride is not the same loop again | 1. Define |
| RK-140 | R1 | Should | Daily rider | continue an unfinished quest another day | I don't lose my progress when I have to go home | 8. Conclude |
| RK-142 | R1 | Should | Touring biker | keep stamps and photos from the places on my trip | I can look back at it and show my friends | 8. Conclude |
| RK-177 | R1 | Should | Rider | get a card made from my quest photos to share on social media or download | I can show my ride off | 8. Conclude |
| RK-178 | R1 | Should | Rider | pick a quest by theme (castles, lighthouses, coffee stops…) | I find quests I care about | 1. Define |
| RK-179 | R1 | Should | Rider | do partner quests (visit a moto shop, school or café) | I discover places made for riders | 2. Locate |
| RK-144 | R1 | Should | Beginner rider | choose a quest marked as beginner-friendly | I can join in without ending up on roads I'm not ready for | 1. Define |
| RK-146 | R1 | Should | Rider looking for company | see group quest rides that are open to join | I can meet people without having to organise a ride myself | 2. Locate |
| RK-147 | R1 | Should | Rider looking for company | see who is joining (and, from R2, message them first) | I know who I'm going to ride with | 4. Confirm |
| RK-249 | R1 | Should | Rider looking for company | see which town a ride-out starts in or near before I ask to join (the exact place only after; D73) | I know whether the start suits me, and the leader's meeting point stays private | 2. Locate |
| RK-250 | R2 | Could | Ride leader | let a rider I declined or took off my ride back in, as an invitation they accept (D74) | a wrong tap or a changed plan doesn't cost them the ride | 4. Confirm |
| RK-251 | R2 | Could | Ride leader | repeat a ride I led months ago, from a copy that keeps only its destination, kind and pace (no meeting point, no riders) | Ride again isn't empty after winter, though ride-outs are deleted after 30 days | 5. Execute |
| RK-149 | R1 | Must | Solo rider | choose who can see my quest progress | other riders only see what I want them to | Foundation |
| RK-150 | R1 | Must | Beginner rider | take part in challenges, points, badges and Top lists that never reward speed or skipping rest | I don't feel pushed to keep up | Foundation |
| RK-151 | R1 | Should | Experienced rider | challenge friends to complete the same quest | we can compete in a friendly way, even if we ride on different days | 1. Define |
| RK-152 | R1 | Must | Daily rider | accept or decline a quest challenge from another rider | I only join when I have the time and want to | 4. Confirm |
| RK-153 | R1 | Should | Solo rider | see how far the riders I challenged have got in the quest | I stay motivated to finish mine | 6. Monitor |
| RK-186 | R1 | Should | Rider | join official challenges, with a new theme every month (e.g. three castle quests in May), and see my progress | I have a goal for the season | 1. Define |
| RK-231 | R2 | Should | Rider | see a theme of the day as a suggestion, without points | I get an idea for today's ride | 1. Define |
| RK-232 | R2 | Should | Rider | see challenges other riders made and take one on | I join what everyone is riding | 1. Define |
| RK-238 | R3 | Should | Rider | win a partner's prize by reaching an official challenge's goal | my season ends with something real | 8. Conclude |
| RK-137 | R2 | Should | Riding group member | join a friendly quest challenge with my group | our ride is more fun together | 1. Define |
| RK-143 | R2 | Should | Experienced rider | create my own quest from my favourite roads and places, for me and my friends, and offer it to everyone after a review | other riders can discover them too | 8. Conclude |
| RK-141 | R4 | Should | Touring biker | see quest places close to my planned route | I can add something interesting without a big detour | 2. Locate |
| RK-138 | Later | Could | Riding group member | see which quest places my group still has to visit | we can decide where to ride next weekend | 2. Locate |
| RK-148 | Later | Could | Riding group member | compare quest stamps with other groups | we have a friendly competition without racing | 8. Conclude |

## Points and badges

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-180 | R1 | Must | Rider | earn points for completed quests and challenges | my riding is rewarded without racing | 8. Conclude |
| RK-181 | R1 | Should | Rider | see my points balance, their history and the points rules | I know what I have and how it works | Foundation |
| RK-182 | R1 | Should | Rider | earn badges for km milestones and other achievements, some with extra points | I have long-term goals, like in a fitness app | 8. Conclude |
| RK-229 | R1 | Should | Rider | see my level, a name for all the points I've earned | I see how far I've come (it unlocks nothing) | 8. Conclude |
| RK-230 | R1 | Should | Rider | earn limited-edition badges in certain weeks of the season | some memories are only from this year | 8. Conclude |
| RK-183 | R3 | Should | Rider | spend points on app options | my points are worth something in the app | 8. Conclude |
| RK-184 | R3 | Should | Rider | trade points for partner rewards, such as a riding school discount or a helmet | I get something real for my riding | 8. Conclude |
| RK-185 | R3 | Must | RoadKin admin | review high-value reward redemptions before they are issued | cheaters can't take partner rewards | Foundation |

## Admin

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-187 | R1 | Must | RoadKin admin | create and edit quests: route, checkpoints, photo rules and points | riders always have good quests | Foundation |
| RK-188 | R1 | Should | RoadKin admin | create and edit official challenges and badges | there is always a goal for the season | Foundation |
| RK-189 | R1 | Must | RoadKin admin | manage partners for Pitstop's Services (and, from R3, their rewards) | riders find businesses we trust | Foundation |
| RK-190 | R1 | Must | RoadKin admin | see an audit log of every admin change | mistakes and misuse can be traced | Foundation |
| RK-191 | R1 | Should | RoadKin admin | review flagged check-ins and remove points gained by cheating | points stay fair | Foundation |
| RK-243 | R3 | Must | RoadKin admin | have reused check-in photos flagged automatically before points can be spent | nobody buys rewards with someone else's photo | Foundation |

## Pitstop and partners

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-192 | R1 | Must | Rider | find places to eat and stay, moto schools, instructors, shops, rentals, bike services and bike evacuation (a category without partners shows OpenStreetMap places or is hidden) | I find the right business for riders | 2. Locate |
| RK-237 | R1 | Must | Rider | call a bike evacuation (tow) from Pitstop or from a breakdown help request | my bike and I get home | 7. Modify (7.5 ★) |
| RK-193 | R1 | Should | Rider | open a partner's page and call, visit the website or get directions | I reach them quickly | 2. Locate |
| RK-194 | R1 | Should | Rider | see the top routes and quests, and how my friends are doing this month | I pick popular rides and stay motivated | 1. Define |
| RK-195 | R2 | Should | Rider | see top bikers who chose to be listed, never by km or time | I find riders to look up to | 1. Define |
| RK-019 | R3 | Must | Repair shop owner | create and update my business profile with my services and opening hours myself (until then the admin lists partners, RK-189) | bikers who need help nearby can find me | Partner side (2.6 ★) |
| RK-020 | R2 | Should | Gas station or restaurant owner | offer a discount to app users, the same for every rider | more bikers stop at my place | Partner side (5.3) |
| RK-124 | R3 | Should | Repair shop owner | receive repair booking requests from riders | I fill my free time slots | Partner side (8.3 ★) |
| RK-125 | R3 | Should | Repair shop owner | get notified when a rider nearby needs urgent repair | I can help and gain a customer | Partner side (7.5 ★) |
| RK-127 | R3 | Should | Business partner | see how many riders viewed my profile and used my discount | I know if the partnership is worth it | Partner side |
| RK-129 | R3 | Could | Driving school | share a beginner route pack (partner quests) with my students | new riders practise on safe roads | Partner side |
| RK-126 | Later | Could | Guesthouse owner | list my rooms and accept bookings from riders | more bikers stay with me | Partner side (2.5) |
| RK-128 | Later | Could | Business partner | pay for a featured place on the map | more riders notice my business | Partner side |

## Map and road reports

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-196 | R1 | Must | Rider | report an accident or an observation (gravel, roadworks, animals…) on the map in one tap | other riders are warned | 5. Execute |
| RK-197 | R1 | Should | Rider | say whether a reported problem is still there or gone | the map stays current | 5. Execute |
| RK-215 | R2 | Should | Rider | get an alert while I record a ride when someone reported an accident or hazard near me | I slow down and look out in time | 5. Execute |
| RK-071 | R1 | Should | Touring biker | read other riders' reports about difficult road sections | I know what to expect | 2. Locate (2.7) |
| RK-005 | R1 | Must | Touring biker | see the nearest motorcycle repair shops when I have a problem on the road (Pitstop › Service and the map) | I can fix my bike and continue my trip | 2. Locate (2.6 ★) |
| RK-198 | Won't | — | Rider | ~~get warnings about speed cameras and radar checks~~ | Won't (5 Dec 2026): banned for riders in Germany and Switzerland, only vague danger zones in France, and it rewards speed (RK-150). PROJECT_PLAN.md §7, D30 | — |
| RK-199 | R2 | Should | Rider | see official road conditions and riding weather on the map | I choose a good road and a good day | 4. Confirm (4.2) |
| RK-236 | R2 | Should | Rider | see the riding weather hour by hour and the best riding window today | I know when to go | 4. Confirm (4.2) |
| RK-076 | R1 | Should | Touring biker | show food, fuel, views or garages on the map | I see only what I need | Foundation |
| RK-072 | R4 | Should | Touring biker | see where my route has long gaps between fuel stations | I refuel in time | 5. Execute (5.2) |
| RK-073 | R4 | Should | Touring biker | see moto-friendly places to stay overnight | I find a safe place for me and my bike | 2. Locate (2.5) |
| RK-075 | R4 | Should | Touring biker | find a replacement overnight stop when I can't reach the planned one | I still have a place to sleep | 7. Modify (7.3) |
| RK-078 | R3 | Could | Touring biker | see partner discounts on the map | I save money on my trip | 1. Define (1.3) |
| RK-074 | Later | Could | Touring biker | book an overnight stop in the app | my first night is confirmed before I leave | 4. Confirm (4.3) |
| RK-077 | Later | Could | Touring biker | save my favourite stops | I can return to them on the next trip | 8. Conclude (8.5) |

## Safety and SOS

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-003 | R1 | Must | Touring biker | ask for help from the SOS pill in the top-right corner of every app screen (hold 2 s to open): where I am, what happened, request help (before I'm in the app, Sign in offers "Emergency? Call 112" instead) | I get help fast after a breakdown or accident | 7. Modify (7.5 ★) |
| RK-200 | R1 | Must | Rider | tell SOS what happened: accident, breakdown, out of fuel or other | I get the right kind of help, and 112 first only when someone may be hurt | 7. Modify (7.5 ★) |
| RK-201 | R1 | Must | Rider | ask friends (and, from R2, riders nearby) for help with a breakdown or an empty tank, without raising an emergency | help comes without scaring anyone | 7. Modify (7.5 ★) |
| RK-088 | R1 | Must | Touring biker | call the local emergency number from the SOS screen, always visible and first when someone may be hurt | I get official help in any country | 7. Modify (7.5 ★) |
| RK-087 | R1 | Must | Touring biker | send my location to my emergency contacts when I ask for help | my family knows where I am | 7. Modify (7.5 ★) |
| RK-089 | R1 | Must | Touring biker | add emergency contacts (trusted persons) with a phone number and email | the app knows who to inform | 3. Prepare (3.7 ★) |
| RK-210 | R1 | Must | Rider | choose who receives my SOS: emergency contacts, friends (riders nearby from R2) | help comes from the people I want | 7. Modify (7.5 ★) |
| RK-211 | R1 | Should | Rider | keep my blood type and medical notes on my phone, shown on the SOS screen for whoever helps me | helpers and medics get key facts, and my health data never leaves my phone | 7. Modify (7.5 ★) |
| RK-203 | R1 | Should | Rider | text my emergency contacts from my own phone with my location in one tap | they hear from me even if they don't have the app | 7. Modify (7.5 ★) |
| RK-104 | R2 | Must | Rider who helps | get an alert when a rider nearby asks for help, if I chose to help (verified riders) | I can help them | 7. Modify (7.5 ★) |
| RK-202 | R2 | Should | Rider | choose to get help requests from riders near me, and switch it off | I help when I can, on my terms | 7. Modify (7.5 ★) |
| RK-004 | R4 | Must | Touring biker | share my itinerary with a trusted person and set check-in times | someone raises the alarm if I don't arrive | 3. Prepare (3.7 ★) |
| RK-011 | R4 | Should | Touring biker | get rest break reminders and a quick fatigue check | I stop before tiredness affects my riding | 6. Monitor (6.5 ★) |
| RK-090 | R4 | Should | Touring biker | let my trusted person know automatically when I reach the overnight stop | they don't have to call me | 5. Execute (5.7) |
| RK-091 | R4 | Should | Touring biker | send my changed itinerary to my trusted person | they know my new plan | 7. Modify (7.7) |
| RK-092 | R4 | Should | Touring biker | confirm my safe return home | my trusted person can stop worrying | 8. Conclude (8.1) |
| RK-093 | R4 | Must | Trusted person | get an alert when the biker misses a check-in | I can act quickly | 3. Prepare (3.7 ★) |
| RK-095 | R4 | Should | Touring biker | answer a quick fatigue check before I depart | I don't start riding too tired | 4. Confirm (4.6 ★) |
| RK-097 | Native | Could | Touring biker | have the app detect a possible crash and alert my contacts | help comes even if I can't press SOS | 7. Modify (7.5 ★) |
| RK-094 | Later | Could | Trusted person | see the biker's live location if they share it | I worry less during the trip | 6. Monitor |
| RK-096 | Later | Could | Touring biker | check a short guide on warning signs such as a new noise | I know if I must stop | 6. Monitor (6.6 ★) |

## Notifications

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-206 | R1 | Must | Rider | get notifications on my phone for friend requests, ride-out changes, challenges and help requests | I don't miss what matters | Foundation |
| RK-122 | R1 | Should | Touring biker | choose which notifications I receive, by group (safety, social, quests and progress, garage and Pitstop) | I only get what matters to me | Foundation |
| RK-123 | R1 | Must | Touring biker | get only safety alerts while I'm riding (riding mode: from Start ride, on by default; from M8 also while recording), with one summary of what waited when I'm done | I am not distracted on the road | 5. Execute |
| RK-248 | R1 | Should | Riding companion | be in riding mode automatically during a ride-out I joined, and end it when I want | nothing distracts me on the group ride, and I don't have to remember to switch it on | 5. Execute |
| RK-212 | R1 | Should | Rider | see all my notifications in one place (the bell on Home), including those held back while I rode | I catch up after the ride | Foundation |

## Support

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-131 | R1 | Should | Touring biker | read answers to common questions | I solve simple problems myself | Foundation |
| RK-132 | R1 | Should | Touring biker | contact support from the app | I get help when something doesn't work | Foundation |
| RK-214 | R1 | Should | Rider | report an app bug or wrong information (a partner, a quest, a report) | it gets fixed | Foundation |
| RK-216 | Later | Could | Rider | ask an AI assistant about the app and get an answer right away | I don't wait for support with simple questions | Foundation |

## Connected devices

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-053 | Native | Should | Touring biker | hear voice directions and alerts in my intercom or helmet headset | I keep my eyes on the road | 5. Execute (5.1) |
| RK-218 | Later | Could | Rider | see my ride and alerts on my smartwatch | I don't need to reach for my phone | 6. Monitor |
| RK-219 | Later | Could | Rider | send quest routes to my GPS unit and bring rides from it (GPX files) | I use the device on my handlebars | 2. Locate (2.1) |

## Touring: trip planning and navigation (behind Ride › Long from R4)

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-006 | R4 | Must | Touring biker | plan a multi-day route with a maximum riding distance per day | each day matches my stamina | 1. Define (1.5 ★) |
| RK-007 | Native | Must | Touring biker | download maps of my route for offline use | I can navigate without internet in rural areas and abroad | 5. Execute (5.1) |
| RK-008 | R4 | Should | Touring biker | see fuel stops and moto-friendly places to eat and stay along my route | I never run out of fuel and can plan my breaks | 2. Locate (2.4, 2.5) |
| RK-033 | R4 | Should | Touring biker | save a list of destinations I want to visit | I can pick my next trip | 1. Define (1.1) |
| RK-034 | R4 | Must | Touring biker | set departure and return dates for a trip | the plan fits my holiday | 1. Define (1.2) |
| RK-035 | R4 | Should | Touring biker | set a maximum budget for a trip | I don't overspend | 1. Define (1.3) |
| RK-036 | Later | Could | Touring biker | see an estimated trip cost for fuel and overnight stays | I can check it fits my budget | 1. Define (1.3) |
| RK-037 | R4 | Should | Touring biker | mark whether I ride solo or with companions | the app shows the right features for my trip | 1. Define (1.4) |
| RK-038 | Later | Could | Touring biker | choose experiences I want on my route, such as coast roads or castles | the trip includes what I enjoy | 1. Define (1.6) |
| RK-039 | R4 | Must | Touring biker | create a route from a start point to an end point | I can see the road ahead | 2. Locate (2.1) |
| RK-040 | R4 | Must | Touring biker | add stops between the start and end of my route | the route goes where I want | 2. Locate (2.1) |
| RK-041 | R4 | Should | Touring biker | compare 2–3 alternative roads to my destination | I can pick the best one | 2. Locate (2.1) |
| RK-042 | R4 | Should | Touring biker | avoid highways, tolls or gravel roads | the route matches my riding style | 2. Locate (2.1) |
| RK-043 | R4 | Must | Touring biker | see distance and riding time for each day | I can plan each day realistically | 1. Define (1.5 ★) |
| RK-046 | R4 | Should | Touring biker | sort my saved routes by date, distance or country | I find the route I need | Foundation |
| RK-047 | Later | Could | Touring biker | search my saved routes by name or country | I don't scroll through a long list | Foundation |
| RK-048 | R4 | Should | Touring biker | rename or delete a saved route | my list stays tidy | Foundation |
| RK-049 | Later | Could | Touring biker | print my route or save it as a PDF | I have a paper backup if my phone dies | Foundation |
| RK-050 | Later | Could | Touring biker | import a GPX route from another app | I can use routes I already have | 2. Locate (2.1) |
| RK-052 | Native | Must | Touring biker | start turn-by-turn navigation | I follow the road without stopping to check the map | 5. Execute (5.1) |
| RK-054 | R4 | Must | Touring biker | see my position compared with the planned route | I know if I am on track | 6. Monitor (6.1) |
| RK-055 | R4 | Should | Touring biker | see the remaining distance and arrival time to the next stop | I know if I am on schedule | 6. Monitor (6.3) |
| RK-056 | R4 | Should | Touring biker | get a new route when a road is closed | I can continue without stopping | 7. Modify (7.1) |
| RK-057 | R4 | Should | Touring biker | shorten the rest of today's route after a delay | I still reach a safe overnight stop | 7. Modify (7.4) |
| RK-136 | R4 | Should | Touring biker | see a day-by-day plan with route, stops, fuel, stays and weather in one place | I can manage a long, complicated ride | 4. Confirm |

## Touring: country rules

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-001 | R4 | Must | Touring biker | see the riding and entry requirements for each country on my route | I avoid fines and surprises at the border | 2. Locate (2.3 ★) |
| RK-002 | R4 | Must | Touring biker | get a short summary of local road signs and riding restrictions when I enter a new country | I ride legally on unfamiliar roads | 5. Execute (5.5 ★) |
| RK-058 | R4 | Must | Touring biker | see the documents I need for each country, such as a vignette or green card | I am not stopped at the border | 2. Locate (2.3 ★) |
| RK-059 | R4 | Must | Touring biker | see the required riding gear for each country | I avoid fines for missing equipment | 2. Locate (2.3 ★) |
| RK-060 | R4 | Must | Touring biker | see motorcycle speed limits for each country | I ride within the law | 5. Execute (5.5 ★) |
| RK-061 | R4 | Should | Touring biker | see rules on daytime lights, lane filtering and alcohol limits | I don't break rules I don't know | 5. Execute (5.5 ★) |
| RK-062 | R4 | Should | Touring biker | get a reminder 30 km before a border | I check the next country's rules in time | 5. Execute (5.5 ★) |
| RK-063 | Later | Could | Touring biker | print a country rules card | I have a paper copy for police or border checks | Foundation |
| RK-064 | R4 | Should | Touring biker | see when the country rules were last updated | I know I can trust the information | 2. Locate (2.3 ★) |
| RK-065 | R4 | Must | RoadKin moderator | update a country's rules card | riders always see correct information | Foundation |

## Touring: weather and road conditions

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-066 | R4 | Must | Touring biker | see the weather forecast for each day of my route | I can choose the best road and day | 2. Locate (2.2) |
| RK-067 | R4 | Should | Touring biker | get an alert about heavy rain or strong wind on today's route | I am not caught by surprise | 6. Monitor (6.4) |
| RK-068 | R4 | Should | Touring biker | see road closures on my first riding day | I can plan around them before I leave | 4. Confirm (4.2) |
| RK-069 | R4 | Should | Touring biker | get a go, delay or change route suggestion before I leave | I make a safe decision to depart | 4. Confirm (4.7 ★) |
| RK-070 | R4 | Should | Touring biker | see the nearest safe stop and the way back when conditions get worse | I can pause or turn back safely | 7. Modify (7.2 ★) |

## Touring: trip preparation

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-009 | R4 | Must | Touring biker | get a pre-trip checklist for my bike, gear, documents and insurance | I leave home prepared and covered | 3. Prepare (3.4 ★) |
| RK-010 | R4 | Must | Touring biker | get weather and road closure alerts with a suggestion to go, delay or change the route | I make a safe decision before and during the ride | 4. Confirm (4.7 ★) |
| RK-079 | R4 | Must | Touring biker | tick off items on my pre-trip checklist | I see what is still missing | 3. Prepare |
| RK-080 | R4 | Should | Touring biker | follow a short guided check of tyres and lights | my bike is safe to ride | 3. Prepare (3.1, 3.2) |
| RK-082 | R4 | Must | Touring biker | check that my insurance covers every country on my route | I am covered if something happens | 3. Prepare (3.4 ★) |
| RK-083 | R4 | Should | Touring biker | store photos of my documents in the app | I can show them even if I lose the originals | 4. Confirm (4.4) |
| RK-084 | Later | Could | Touring biker | get a packing list based on the expected weather | I take the right clothing | 3. Prepare (3.5) |
| RK-085 | Later | Could | Touring biker | get a list of essential tools and supplies | I can fix small problems myself | 3. Prepare (3.6) |
| RK-086 | R4 | Should | Touring biker | get a reminder 2 days before departure | I have time to finish preparing | 3. Prepare |

## Touring: after the trip

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-113 | R4 | Should | Touring biker | write notes on what to change next time | I prepare better for the next trip | 8. Conclude (8.7 ★) |
| RK-016 | Later | Could | Touring biker | see a trip summary with spending, distance per day and notes for next time | I plan my next trip better | 8. Conclude (8.7 ★) |
| RK-112 | Later | Could | Touring biker | compare what I spent with my trip budget | I know if I stayed within it | 8. Conclude (8.4) |
| RK-114 | Later | Could | Touring biker | print my trip summary or save it as a PDF | I can keep or share it | Foundation |
