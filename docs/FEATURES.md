# RoadKin feature backlog

Source: `RoadKin_update.xlsx` (153 user stories, RK-001…RK-153); stories found during the build continue from RK-154 (now up to RK-162). IDs are stable: refer to them in commits, issues and Claude Code prompts (e.g. "implement RK-021").

**Release key**

- **R1 Core**: accounts, profile, ride-outs, quests and challenges, map with stops, SOS, community safety.
- **R2 Touring**: trip planning, country rules, weather, trip preparation, trusted-person check-ins, ride history.
- **R3 Business**: payments, Premium pass, partners, discounts, bookings.
- **Native**: needs the app-store (Capacitor) build: background GPS, crash detection, turn-by-turn voice, offline maps.
- **Later**: "Could" priority, parked until R1–R3 ship.

Release assignment is a first proposal made from the group and priority columns. Move stories freely; keep the ID.

Moves so far (decided 4 Dec 2026, M2 planning): RK-101 group live location R1 → Native (it needs background GPS, and M2 has no live location tracking); RK-134 suggested loop ride R1 → R2 (it needs route planning). Added: RK-155 Kin links (Must, because "Kin" in RK-032's visibility settings and in ride-out visibility needs them).

Team feedback (5 Dec 2026): connecting with Kin must be as simple as on Facebook, Instagram or LinkedIn, so Kin becomes a mutual request model. Added RK-156…RK-162 (M2 tasks 4 and 6). RK-155 now means invite links for friends not on RoadKin yet, which start a normal request. RK-106's Block moves to M2; Report stays in M6. No phone-contact import (GDPR).

## Summary

| Release | Must | Should | Could | Total |
|---|---|---|---|---|
| R1 | 28 | 25 | 0 | 53 |
| R2 | 22 | 40 | 0 | 62 |
| R3 | 4 | 6 | 0 | 10 |
| Native | 2 | 2 | 1 | 5 |
| Later | 0 | 0 | 32 | 32 |

## Account and profile

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-021 | R1 | Must | Touring biker | sign up with my email or Google account | I can start using the app quickly | Foundation |
| RK-022 | R1 | Must | Touring biker | log in and log out | my data stays safe on a shared phone | Foundation |
| RK-023 | R1 | Must | Touring biker | reset my password | I can get back into my account if I forget it | Foundation |
| RK-024 | R1 | Should | Touring biker | add my name, photo and motorcycle model to my profile | other riders know who I am | Foundation |
| RK-025 | R1 | Must | Touring biker | view and edit my profile | my information stays up to date | Foundation |
| RK-026 | R1 | Should | Touring biker | add my motorcycle's fuel range | the app warns me before long stretches without fuel | 2. Locate (2.4) |
| RK-027 | R1 | Must | Touring biker | delete my account and data | I control my personal data | Foundation |
| RK-028 | Later | Could | Touring biker | download a copy of my personal data | I can keep it or move it to another app | Foundation |
| RK-154 | R1 | Must | Touring biker | sign up again with my email and get a new code if I never entered the first one | an abandoned sign-up never locks me out of my own email | Foundation |

## Settings and payment

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-017 | R1 | Must | Touring biker | use the app in English, Latvian or Russian (Lithuanian and Estonian later) | I understand all rules and alerts clearly | Foundation |
| RK-018 | R3 | Must | Touring biker | buy a 2-week Premium pass for €5–7 | I only pay when I travel and stay within my trip budget | 1. Define (1.3) |
| RK-029 | R1 | Should | New rider | see a short intro to the main features on first launch | I understand what the app can do | Foundation |
| RK-030 | Later | Could | Touring biker | choose kilometres or miles | distances look familiar to me | Foundation |
| RK-031 | Later | Could | Touring biker | switch between light and dark mode | I can read the screen in sunlight and at night | Foundation |
| RK-032 | R1 | Must | Touring biker | choose who can see my location | I feel safe using the app | Foundation |
| RK-117 | R3 | Must | Touring biker | use the free version without paying | I can try the app before buying | Foundation |
| RK-118 | R3 | Must | Touring biker | pay with card, Apple Pay or Google Pay | paying is quick | Foundation |
| RK-119 | R3 | Should | Touring biker | see when my Premium pass ends | I am not surprised when features lock | Foundation |
| RK-120 | R3 | Should | Touring biker | get a receipt by email | I have proof of payment | Foundation |
| RK-121 | Later | Could | Touring biker | get a discount when a friend I invited joins | I am rewarded for recommending the app | 8. Conclude (8.6) |

## Community and trust

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-013 | R1 | Must | Touring biker | verify my profile with my phone number and driving licence (1-time) | other riders can trust me when they need help | 2. Locate (2.6 ★) |
| RK-014 | R1 | Should | Touring biker | see verified riders who are riding nearby if they choose to share it | I know help is close even when I ride solo | 2. Locate (2.6 ★) |
| RK-015 | R1 | Should | Touring biker | rate road sections and stops and read other riders' comments | riders warn each other about difficult roads and good places | 8. Conclude (8.6) |
| RK-104 | R1 | Must | Verified biker | get an alert when a rider nearby sends an SOS | I can help them | 7. Modify (7.5 ★) |
| RK-105 | R1 | Should | Touring biker | send a message to another verified rider | we can arrange help or a ride | 7. Modify (7.5 ★) |
| RK-155 | R1 | Must | Rider | invite friends who aren't on RoadKin yet with a link (or code) that brings them my Kin request | I can share rides, and later my location and quest progress, only with them | Foundation |
| RK-156 | R1 | Must | Rider | pick a unique @handle that I can change | friends can find me and I can say who I am in one word | Foundation |
| RK-157 | R1 | Must | Rider | choose who can find me: everyone, only people with my link or QR, or nobody | strangers can't find me unless I want them to | Foundation |
| RK-158 | R1 | Must | Rider | send a Kin request in one tap from search (by @handle or name), a rider's profile or a ride's rider list | connecting is as easy as on other social apps | Foundation |
| RK-159 | R1 | Should | Rider | show my personal QR code and scan another rider's | we can become Kin when we meet in person | Foundation |
| RK-160 | R1 | Must | Rider | see incoming Kin requests with a badge, accept or decline them, and withdraw requests I sent | I decide who becomes my Kin, and declining is never awkward (the sender isn't told) | Foundation |
| RK-161 | R1 | Should | Rider | see riders I've ridden with as Kin suggestions | I can stay in touch with people from a good ride | 8. Conclude |
| RK-162 | R1 | Must | Rider | be protected from request spam by a daily limit and a waiting time before the same rider can ask again | requests stay welcome, not a nuisance | Foundation |
| RK-106 | R1 | Must | Touring biker | block or report a rider (block: M2; report: M6) | I feel safe in the community | Foundation |
| RK-107 | Later | Could | Touring biker | share a route link with a friend through WhatsApp | I can invite others to ride it | 8. Conclude (8.6) |
| RK-108 | R1 | Must | RoadKin moderator | review reported riders and comments | the community stays safe | Foundation |

## Safety and emergency help

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-003 | R1 | Must | Touring biker | send an SOS alert with my location to verified riders nearby from the SOS pill in the top-right corner of every app screen (hold 2 s to open; before I'm in the app, Sign in offers "Emergency? Call 112" instead) | I get help fast after a breakdown or accident | 7. Modify (7.5 ★) |
| RK-004 | R2 | Must | Touring biker | share my itinerary with a trusted person and set check-in times | someone raises the alarm if I don't arrive | 3. Prepare (3.7 ★) |
| RK-005 | R1 | Must | Touring biker | see the nearest motorcycle repair shops when I have a problem on the road | I can fix my bike and continue my trip | 2. Locate (2.6 ★) |
| RK-011 | R2 | Should | Touring biker | get rest break reminders and a quick fatigue check | I stop before tiredness affects my riding | 6. Monitor (6.5 ★) |
| RK-087 | R1 | Must | Touring biker | send my location to my emergency contacts when I press SOS | my family knows where I am | 7. Modify (7.5 ★) |
| RK-088 | R1 | Must | Touring biker | call the local emergency number from the SOS screen | I get official help in any country | 7. Modify (7.5 ★) |
| RK-089 | R1 | Must | Touring biker | add trusted persons to my profile | the app knows who to inform | 3. Prepare (3.7 ★) |
| RK-090 | R2 | Should | Touring biker | let my trusted person know automatically when I reach the overnight stop | they don't have to call me | 5. Execute (5.7) |
| RK-091 | R2 | Should | Touring biker | send my changed itinerary to my trusted person | they know my new plan | 7. Modify (7.7) |
| RK-092 | R2 | Should | Touring biker | confirm my safe return home | my trusted person can stop worrying | 8. Conclude (8.1) |
| RK-093 | R2 | Must | Trusted person | get an alert when the biker misses a check-in | I can act quickly | 3. Prepare (3.7 ★) |
| RK-094 | Later | Could | Trusted person | see the biker's live location if they share it | I worry less during the trip | 6. Monitor |
| RK-095 | R2 | Should | Touring biker | answer a quick fatigue check before I depart | I don't start riding too tired | 4. Confirm (4.6 ★) |
| RK-096 | Later | Could | Touring biker | check a short guide on warning signs such as a new noise | I know if I must stop | 6. Monitor (6.6 ★) |
| RK-097 | Native | Could | Touring biker | have the app detect a possible crash and alert my contacts | help comes even if I can't press SOS | 7. Modify (7.5 ★) |

## Quests and friendly challenges

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-137 | R1 | Should | Riding group member | join a friendly quest challenge with my group | our ride is more fun together | 1. Define |
| RK-138 | Later | Could | Riding group member | see which quest places my group still has to visit | we can decide where to ride next weekend | 2. Locate |
| RK-139 | R1 | Should | Daily rider | pick a short quest I can finish after work | my evening ride is not the same loop again | 1. Define |
| RK-140 | R1 | Should | Daily rider | continue an unfinished quest another day | I don't lose my progress when I have to go home | 8. Conclude |
| RK-141 | R2 | Should | Touring biker | see quest places close to my planned route | I can add something interesting without a big detour | 2. Locate |
| RK-142 | R1 | Should | Touring biker | keep stamps and photos from the places on my trip | I can look back at it and show my friends | 8. Conclude |
| RK-143 | Later | Could | Experienced rider | create a quest from my favourite roads and places | other riders can discover them too | 8. Conclude |
| RK-144 | R1 | Should | Beginner rider | choose a quest marked as beginner-friendly | I can join in without ending up on roads I'm not ready for | 1. Define |
| RK-145 | R1 | Should | Solo rider | do a quest on my own and get stamps when I stop | I have a goal for the ride even when nobody can join me | 6. Monitor |
| RK-146 | R1 | Should | Rider looking for company | see group quest rides that are open to join | I can meet people without having to organise a ride myself | 2. Locate |
| RK-147 | R1 | Should | Rider looking for company | see who is joining and send them a message first | I know who I'm going to ride with | 4. Confirm |
| RK-148 | Later | Could | Riding group member | compare quest stamps with other groups | we have a friendly competition without racing | 8. Conclude |
| RK-149 | R1 | Must | Solo rider | choose who can see my quest progress | other riders only see what I want them to | Foundation |
| RK-150 | R1 | Must | Beginner rider | take part in challenges that never reward speed or skipping rest | I don't feel pushed to keep up | Foundation |
| RK-151 | R1 | Should | Experienced rider | challenge another rider to complete the same quest | we can compete in a friendly way, even if we ride on different days | 1. Define |
| RK-152 | R1 | Must | Daily rider | accept or decline a quest challenge from another rider | I only join when I have the time and want to | 4. Confirm |
| RK-153 | Later | Could | Solo rider | see how far the rider I challenged has got in the quest | I stay motivated to finish mine | 6. Monitor |

## Quick daily rides

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-133 | R1 | Must | Daily rider | plan a daily ride in a few taps | I can set off quickly | 1. Define |
| RK-134 | R2 | Should | Daily rider | get a suggested loop ride based on my free time | I can ride without planning the route myself | 2. Locate |
| RK-135 | R1 | Should | Daily rider | repeat a saved ride in one tap | I don't set it up again | 5. Execute |

## Group riding

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-098 | R2 | Should | Riding companion | join a trip plan that a friend invited me to | we plan the trip together | 1. Define (1.4) |
| RK-099 | Later | Could | Riding companion | agree on riding rules for the trip, such as rain or night riding | we know what each of us accepts | 1. Define (1.7 ★) |
| RK-100 | R1 | Should | Riding companion | confirm meeting arrangements before departure | everyone knows where and when to meet | 4. Confirm (4.5) |
| RK-101 | Native | Should | Riding companion | share my live location with my group | we can find each other | 5. Execute (5.6 ★) |
| RK-102 | R1 | Should | Riding companion | set a new meeting point when we get separated | we meet again quickly | 5. Execute (5.6 ★) |
| RK-103 | Later | Could | Riding companion | see when companions reach the meeting point | I know everyone is safe | 6. Monitor (6.7) |

## Stops and partner map

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-072 | R2 | Must | Touring biker | get a warning about stretches longer than my fuel range | I refuel in time | 5. Execute (5.2) |
| RK-073 | R1 | Should | Touring biker | see moto-friendly places to stay overnight | I find a safe place for me and my bike | 2. Locate (2.5) |
| RK-074 | Later | Could | Touring biker | book an overnight stop in the app | my first night is confirmed before I leave | 4. Confirm (4.3) |
| RK-075 | R2 | Should | Touring biker | find a replacement overnight stop when I can't reach the planned one | I still have a place to sleep | 7. Modify (7.3) |
| RK-076 | R1 | Should | Touring biker | filter the map by fuel, food, stays or repair | I see only what I need | Foundation |
| RK-077 | Later | Could | Touring biker | save my favourite stops | I can return to them on the next trip | 8. Conclude (8.5) |
| RK-078 | Later | Could | Touring biker | see partner discounts on the map | I save money on my trip | 1. Define (1.3) |

## Notifications

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-122 | R1 | Should | Touring biker | choose which notifications I receive | I only get what matters to me | Foundation |
| RK-123 | R1 | Must | Touring biker | mute non-urgent notifications while riding | I am not distracted on the road | 5. Execute |

## Support

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-131 | R1 | Should | Touring biker | read answers to common questions | I solve simple problems myself | Foundation |
| RK-132 | R1 | Should | Touring biker | contact support from the app | I get help when something doesn't work | Foundation |

## Trip planning and navigation

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-006 | R2 | Must | Touring biker | plan a multi-day route with a maximum riding distance per day | each day matches my stamina | 1. Define (1.5 ★) |
| RK-007 | Native | Must | Touring biker | download maps of my route for offline use | I can navigate without internet in rural areas and abroad | 5. Execute (5.1) |
| RK-008 | R2 | Should | Touring biker | see fuel stops and moto-friendly places to eat and stay along my route | I never run out of fuel and can plan my breaks | 2. Locate (2.4, 2.5) |
| RK-033 | R2 | Should | Touring biker | save a list of destinations I want to visit | I can pick my next trip | 1. Define (1.1) |
| RK-034 | R2 | Must | Touring biker | set departure and return dates for a trip | the plan fits my holiday | 1. Define (1.2) |
| RK-035 | R2 | Should | Touring biker | set a maximum budget for a trip | I don't overspend | 1. Define (1.3) |
| RK-036 | Later | Could | Touring biker | see an estimated trip cost for fuel and overnight stays | I can check it fits my budget | 1. Define (1.3) |
| RK-037 | R2 | Should | Touring biker | mark whether I ride solo or with companions | the app shows the right features for my trip | 1. Define (1.4) |
| RK-038 | Later | Could | Touring biker | choose experiences I want on my route, such as coast roads or castles | the trip includes what I enjoy | 1. Define (1.6) |
| RK-039 | R2 | Must | Touring biker | create a route from a start point to an end point | I can see the road ahead | 2. Locate (2.1) |
| RK-040 | R2 | Must | Touring biker | add stops between the start and end of my route | the route goes where I want | 2. Locate (2.1) |
| RK-041 | R2 | Should | Touring biker | compare 2–3 alternative roads to my destination | I can pick the best one | 2. Locate (2.1) |
| RK-042 | R2 | Should | Touring biker | avoid highways, tolls or gravel roads | the route matches my riding style | 2. Locate (2.1) |
| RK-043 | R2 | Must | Touring biker | see distance and riding time for each day | I can plan each day realistically | 1. Define (1.5 ★) |
| RK-044 | R2 | Must | Touring biker | save a route | I can open it later | Foundation |
| RK-045 | R2 | Must | Touring biker | view all my saved routes in a list | I find my routes quickly | Foundation |
| RK-046 | R2 | Should | Touring biker | sort my saved routes by date, distance or country | I find the route I need | Foundation |
| RK-047 | Later | Could | Touring biker | search my saved routes by name or country | I don't scroll through a long list | Foundation |
| RK-048 | R2 | Should | Touring biker | rename or delete a saved route | my list stays tidy | Foundation |
| RK-049 | Later | Could | Touring biker | print my route or save it as a PDF | I have a paper backup if my phone dies | Foundation |
| RK-050 | Later | Could | Touring biker | import a GPX route from another app | I can use routes I already have | 2. Locate (2.1) |
| RK-051 | R2 | Should | Touring biker | discover curated scenic routes in the Baltics | I find new roads worth riding | 1. Define (1.6) |
| RK-052 | Native | Must | Touring biker | start turn-by-turn navigation | I follow the road without stopping to check the map | 5. Execute (5.1) |
| RK-053 | Native | Should | Touring biker | hear voice directions in my helmet headset | I keep my eyes on the road | 5. Execute (5.1) |
| RK-054 | R2 | Must | Touring biker | see my position compared with the planned route | I know if I am on track | 6. Monitor (6.1) |
| RK-055 | R2 | Should | Touring biker | see the remaining distance and arrival time to the next stop | I know if I am on schedule | 6. Monitor (6.3) |
| RK-056 | R2 | Should | Touring biker | get a new route when a road is closed | I can continue without stopping | 7. Modify (7.1) |
| RK-057 | R2 | Should | Touring biker | shorten the rest of today's route after a delay | I still reach a safe overnight stop | 7. Modify (7.4) |
| RK-130 | R2 | Should | New rider | see beginner-friendly routes | I build confidence before longer trips | 1. Define (1.5 ★) |
| RK-136 | R2 | Should | Touring biker | see a day-by-day plan with route, stops, fuel, stays and weather in one place | I can manage a long, complicated ride | 4. Confirm |

## Country rules

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-001 | R2 | Must | Touring biker | see the riding and entry requirements for each country on my route | I avoid fines and surprises at the border | 2. Locate (2.3 ★) |
| RK-002 | R2 | Must | Touring biker | get a short summary of local road signs and riding restrictions when I enter a new country | I ride legally on unfamiliar roads | 5. Execute (5.5 ★) |
| RK-058 | R2 | Must | Touring biker | see the documents I need for each country, such as a vignette or green card | I am not stopped at the border | 2. Locate (2.3 ★) |
| RK-059 | R2 | Must | Touring biker | see the required riding gear for each country | I avoid fines for missing equipment | 2. Locate (2.3 ★) |
| RK-060 | R2 | Must | Touring biker | see motorcycle speed limits for each country | I ride within the law | 5. Execute (5.5 ★) |
| RK-061 | R2 | Should | Touring biker | see rules on daytime lights, lane filtering and alcohol limits | I don't break rules I don't know | 5. Execute (5.5 ★) |
| RK-062 | R2 | Should | Touring biker | get a reminder 30 km before a border | I check the next country's rules in time | 5. Execute (5.5 ★) |
| RK-063 | Later | Could | Touring biker | print a country rules card | I have a paper copy for police or border checks | Foundation |
| RK-064 | R2 | Should | Touring biker | see when the country rules were last updated | I know I can trust the information | 2. Locate (2.3 ★) |
| RK-065 | R2 | Must | RoadKin moderator | update a country's rules card | riders always see correct information | Foundation |

## Weather and road conditions

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-066 | R2 | Must | Touring biker | see the weather forecast for each day of my route | I can choose the best road and day | 2. Locate (2.2) |
| RK-067 | R2 | Should | Touring biker | get an alert about heavy rain or strong wind on today's route | I am not caught by surprise | 6. Monitor (6.4) |
| RK-068 | R2 | Should | Touring biker | see road closures on my first riding day | I can plan around them before I leave | 4. Confirm (4.2) |
| RK-069 | R2 | Should | Touring biker | get a go, delay or change route suggestion before I leave | I make a safe decision to depart | 4. Confirm (4.7 ★) |
| RK-070 | R2 | Should | Touring biker | see the nearest safe stop and the way back when conditions get worse | I can pause or turn back safely | 7. Modify (7.2 ★) |
| RK-071 | R2 | Should | Touring biker | read other riders' reports about difficult road sections | I know what to expect | 2. Locate (2.7) |

## Trip preparation

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-009 | R2 | Must | Touring biker | get a pre-trip checklist for my bike, gear, documents and insurance | I leave home prepared and covered | 3. Prepare (3.4 ★) |
| RK-010 | R2 | Must | Touring biker | get weather and road closure alerts with a suggestion to go, delay or change the route | I make a safe decision before and during the ride | 4. Confirm (4.7 ★) |
| RK-079 | R2 | Must | Touring biker | tick off items on my pre-trip checklist | I see what is still missing | 3. Prepare |
| RK-080 | R2 | Should | Touring biker | follow a short guided check of tyres and lights | my bike is safe to ride | 3. Prepare (3.1, 3.2) |
| RK-081 | R2 | Should | Touring biker | see when my bike next needs servicing before a trip | I service it before I leave | 3. Prepare (3.3) |
| RK-082 | R2 | Must | Touring biker | check that my insurance covers every country on my route | I am covered if something happens | 3. Prepare (3.4 ★) |
| RK-083 | R2 | Should | Touring biker | store photos of my documents in the app | I can show them even if I lose the originals | 4. Confirm (4.4) |
| RK-084 | Later | Could | Touring biker | get a packing list based on the expected weather | I take the right clothing | 3. Prepare (3.5) |
| RK-085 | Later | Could | Touring biker | get a list of essential tools and supplies | I can fix small problems myself | 3. Prepare (3.6) |
| RK-086 | R2 | Should | Touring biker | get a reminder 2 days before departure | I have time to finish preparing | 3. Prepare |

## Ride history

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-109 | R2 | Should | Touring biker | have my rides saved automatically | I keep my ride history in one place | 8. Conclude (8.5) |
| RK-110 | R2 | Should | Touring biker | view my ride history as a list | I can look back at past trips | Foundation |
| RK-111 | Later | Could | Touring biker | sort my ride history by date or distance | I find a trip quickly | Foundation |
| RK-112 | Later | Could | Touring biker | compare what I spent with my trip budget | I know if I stayed within it | 8. Conclude (8.4) |
| RK-113 | R2 | Should | Touring biker | write notes on what to change next time | I prepare better for the next trip | 8. Conclude (8.7 ★) |
| RK-114 | Later | Could | Touring biker | print my trip summary or save it as a PDF | I can keep or share it | Foundation |

## After the trip and maintenance

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-012 | R2 | Should | Touring biker | get service reminders and book a repair at a partner shop after my trip | problems found on the trip get fixed in time | 8. Conclude (8.3 ★) |
| RK-016 | Later | Could | Touring biker | see a trip summary with spending, distance per day and notes for next time | I plan my next trip better | 8. Conclude (8.7 ★) |
| RK-115 | Later | Could | Touring biker | log maintenance I have done | I keep my bike's service history | 3. Prepare (3.3) |
| RK-116 | R2 | Should | Touring biker | report a problem I noticed during the trip | I don't forget to fix it | 8. Conclude (8.2) |

## Business partners

| ID | Release | Priority | As a… | I want to… | So that… | JTBD |
|---|---|---|---|---|---|---|
| RK-019 | R3 | Must | Repair shop owner | create a business profile on the partner map with my services and opening hours | bikers who need help nearby can find me | Partner side (2.6 ★) |
| RK-020 | R3 | Should | Gas station or restaurant owner | offer a discount to app users | more bikers stop at my place | Partner side (5.3) |
| RK-124 | R3 | Should | Repair shop owner | receive repair booking requests from riders | I fill my free time slots | Partner side (8.3 ★) |
| RK-125 | R3 | Should | Repair shop owner | get notified when a rider nearby needs urgent repair | I can help and gain a customer | Partner side (7.5 ★) |
| RK-126 | Later | Could | Guesthouse owner | list my rooms and accept bookings from riders | more bikers stay with me | Partner side (2.5) |
| RK-127 | R3 | Should | Business partner | see how many riders viewed my profile and used my discount | I know if the partnership is worth it | Partner side |
| RK-128 | Later | Could | Business partner | pay for a featured place on the map | more riders notice my business | Partner side |
| RK-129 | Later | Could | Driving school | share a beginner route pack with my students | new riders practise on safe roads | Partner side |
