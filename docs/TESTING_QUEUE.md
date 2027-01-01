# Testing queue

Live tests waiting for the project owner, newest at the bottom (D75). Building doesn't wait for them. A step that fails becomes a bug task, which goes before new features.

How to use it: check that Settings › About shows at least the version of the entry, do the steps, and report what happened. Claude Code writes the result and the date into the entry; nothing is deleted. Never dial 112 in a test. No names, positions or log entries in this file: the repo is public.

| Status | Meaning |
|---|---|
| Waiting | Merged and live, not tested yet; says in which session it is tested |
| Closed | Automatic tests prove every step a person would check, and the entry names them |
| Not live yet | Built, waiting for its merge |
| Passed, Failed | With the date; a failed one names its bug task |

## The plan: ten sessions before real riders

Made on 30 December 2026 from every waiting entry. The most important come first; each takes 15 to 20 minutes. "Automatic tests" means the app in a phone-sized browser against a stand-in server, and the real database rules in their own tests. They can't show a push arriving, the dialler, real GPS, a real camera, sunlight or an iPhone, so that is what the sessions are for.

A and B are two accounts that are friends, each on its own phone. Never dial 112. Numbers in brackets are the entries below, with the exact steps. After each session, say which number went wrong and what you saw; "all fine" is enough otherwise.

| # | Session | Needs | What to do | Entries |
|---|---|---|---|---|
| 1 | **SOS to a friend** | Two phones, outdoors | A picks B. B taps Start ride and closes RoadKin. A sends Breakdown, B gets the push, opens the place in the maps app and answers 15 min; A sees it and taps I'm OK. Once more with Accident. At the end, B taps "Also pick A" | 23, 32 |
| 2 | **SOS without friends or internet** | One phone, outdoors, and two people who agreed to get a text; an iPhone too if you can borrow one | The position on the sheet against a maps app; Call 112 opens the dialler (go back). Tell one contact; that person says no. In flight mode: medical information shows, and Text all of them has both numbers | 5, 7 |
| 3 | **Privacy and blocking** | Two phones, A by a window or outdoors | A sends a pin, B opens it in the maps app. B's push shows no text. A blocks B: B can no longer find A, open the chat or see A's rides. Unblock and become friends again | 43, 21 |
| 4 | **Reporting and suspension** | Two phones, one with the admin account and its authenticator app | B reports a rider and a message; your phone gets the push. Delete the message; B gets the push and the reason. Suspend B for a day: B can't post, but SOS opens. Lift it | 11, 20, 45, 8 |
| 5 | **Sign-up as a new rider** | One phone and an email address RoadKin doesn't know; daylight if possible | From a private window to Home (the codes of all three emails arrive and work: 101). With real Gmail, Outlook and inbox.lv addresses: is the code in spam, and how long does it take? Then sign out, and in again with Google. Read Help, send Report a problem, and delete the account at the end | 94, 77, 80 |
| 6 | **Offline** | One phone, with RoadKin closed for over an hour before | Flight mode, then open RoadKin: Home, not Sign in; SOS opens; Quest and Pitstop show what they had. Flight mode off: your data is back within a minute | 4, 92, 90 |
| 7 | **Notifications and riding mode** | Two phones, one of them an iPhone if you can | A friend request and a chat message arrive with RoadKin closed. After Start ride nothing does, then one summary after End ride. After signing out, nothing. Last: add a service that is overdue, and look for its push at about 08:10 the next morning | 1, 2, 3, 18, 19, 30 |
| 8 | **A quest on the spot** | One phone, outdoors, with a test quest whose stops are near you | Take the photo too far away, then walk in. Is 50 m enough where you stand? Both cameras, the marks in sunlight. Share the quest card. On the way, one Gravel report, ended with Gone | 46, 61, 69, 78, 48, 67 |
| 9 | **The Android app** | One phone, at home, with the new test app | Sign in, also with Google; Back; sharing; saving a GPX file; scanning a QR; the dialler; opening a link in the app. Then Record on your next drive | 96, 102 |
| 10 | **Reading and reach** | One phone, a few minutes of it in sunlight | Large text, swiping between tabs, the map moving with every layer on, dots and place pages in sunlight, and TalkBack over Home, Ride and Map | 93, 54, 66, 72, 88 |

Sessions 1 to 7 come before the first real riders. 8 to 10 can follow in their first weeks.

Not in the plan: the two things left open by the drive (95); Record on the web (81, 83, 84), which is open to admins only and gets its own drive before it opens; and chat photos (45, steps 3 to 5), which wait for Supabase Pro.

## Entries

### 23. SOS to the friends a rider picked (M6 task 6) — test this first
**Waiting, session 1:** steps 1 and 3 to 8. Step 2 and 9 are proven by `sosDispatch.spec` and `sos.test.sql`.

Version 0.7.18 · at the top of the queue on the project owner's word (22 Dec 2026) · two accounts, A and B, friends, on two phones; B with notifications on; outdoors for the position. **Don't call 112.** The function `notify` was redeployed on 22 Dec 2026.

1. On A: Settings › SOS and emergency › Who gets my SOS: Pick B. "B gets your SOS and is told." On B: a push "A picked you to get their SOS"; Settings › SOS and emergency › Riders who may alert me lists A.
2. On B: Say no, then the second tap. A gets "B won't get your SOS", and A's list marks B "Said no". On B: Take it back.
3. On B: Settings › Notifications, turn Friends and Ride-outs off; Ride › Start ride; close RoadKin.
4. On A, outdoors: hold SOS, Show my position, Breakdown. The sheet says it goes to 1 friend. Ask my friends for help: "Sent to 1 friend. It reached 1 phone." (more if B has more than one phone).
5. On B: within seconds a push "A asks for help", although B is riding with those switches off. Tap it: A's name, bike, Breakdown, the Plus Code; Directions opens the maps app at A's place. Tap 15 min.
6. On A: the sheet shows "B is coming, in about 15 min" without a reload.
7. On A: I'm OK, then the second tap. B gets "A is OK"; B's help screen says it ended, with no place and no Directions.
8. Again with Accident: B's push says "SOS from A. Someone may be hurt", and the help screen points to 112.
9. On an account with a friend and nobody picked: Home shows "Who gets your SOS?" under the bike card. Not now hides it; it doesn't come back for 30 days on that phone, also not on the Ride tab after Start ride.


### 1. The inbox behind Home's bell (M6 task 3, RK-212)
**Waiting, session 7:** step 1, on the way. The rest is proven by `inbox.spec`, `rideOutLeader.spec` and `notifications.test.sql`.

Version 0.6.0 · two devices, A and B, each with its own account

1. A asks B to be friends (end the friendship first if needed). On B, Home's bell shows a gold number without a reload. Tap the bell, then the entry: Friends › Requests opens.
2. B accepts. A's bell counts, and the entry says that B accepted.
3. A posts a ride-out for everyone, B asks to join, A accepts. Each sees the other's step in the inbox.
4. A moves the meeting point twice. B's inbox has one "Plan changed" entry, not two.
5. A takes B off the ride. B's inbox says "You're no longer on this ride-out", without a name or a reason, and that entry opens nothing.
6. Tap Mark all read. The dots and the number go.

### 2. Push notifications (M6 task 3, RK-206, RK-122)
**Waiting, session 7:** steps 1, 3, 6 and 7. Steps 2, 4 and 5 are proven by `pwa.spec`, `push.test.sql` and `notifications.test.sql`.

Version 0.6.1: the push keys were set up on 18 Dec 2026 (the notify secret rotated the same day), and the live app has the public key since the rebuild of 0.7.1 · the Android phone, the computer, and an iPhone if there is one

1. Phone: Settings › Notifications › Notifications on this phone. The phone asks; allow it. Close RoadKin completely.
2. Computer: ask the phone's account to be friends. The phone shows "{name} wants to be your friend" within a few seconds. Tap it: Friends › Requests opens.
3. With RoadKin open on the phone on another screen, cause a second one. Tapping it goes to its screen without a reload.
4. A ride the phone's account joined: take it off the ride, then (on another ride) block it. Both pushes say "You're no longer on this ride-out: {destination}", with no difference between them. Decline a request to join: no push.
5. Turn Friends off in Settings › Notifications. A new friend request gives no push, but is in the inbox.
6. Sign out on the phone. Nothing arrives any more.
7. iPhone: in Safari the screen says the app must be installed. In the installed app, steps 1 to 3 work.

### 3. Riding mode (M6 task 4, RK-123, RK-248)
**Waiting, session 7:** steps 2 to 4. The rest, midnight included, is proven by `riding.spec` and `riding_mode.test.sql`.

Version 0.6.2 · the Android phone and the computer; push works now, so all six steps can be tested

1. Phone: Ride › Start ride. The card says until when, the SOS pill is larger in the same place, and the Ride button has a cyan ring on every screen.
2. Close RoadKin on the phone. From the computer, ask the phone's account to be friends. No push comes. Open the app: the inbox has it.
3. Close and open RoadKin: riding mode is still on. Tap End ride: the pill and the ring are back to normal.
4. Right after End ride, one push says "1 notification while you rode".
5. Post a ride-out on the computer that leaves in a few minutes and is back 10 minutes later; join it with the phone and close the app. The ride's page says from when until when riding mode will be on. At the departure it starts by itself; a change on another ride gives no push until the planned end, then one summary comes.
6. One evening: leave Start ride on past midnight. It is off by itself at midnight.

### 4. Opened without a network, hours later (bug found while building M6 task 5)
**Waiting, session 6:** all steps; `offlineStart.spec` proves it only for a browser on a computer.

Version 0.6.3 · the Android phone

1. Signed in, close RoadKin completely and leave it for more than an hour.
2. Turn on flight mode and open RoadKin. Home opens at once, not Sign in, and the SOS pill is there. Hold it: Call 112 shows (don't call).
3. Turn flight mode off. Within a minute Home and Friends show your data again, without signing in.

### 5. The SOS sheet and medical information (M6 task 5, RK-200, RK-088, RK-211)
**Waiting, session 2:** steps 1, 3 and 4 on a real phone; the layout and sign-out are proven by `sosSheet.spec`.

Version 0.6.4 · the Android phone, and an iPhone if there is one. **Don't call 112**

1. Outdoors, hold SOS. Tap Show my position if it's there and allow it. The position, the Plus Code and the metres show, and follow you when you walk. Paste a copied position into a map app: it is where you stand.
2. Tap Breakdown: Call 112 is still first, in outline. Tap Accident: large and red again.
3. Tap Call 112: the phone's dialer opens with 112 filled in. **Go back without calling.** On an iPhone, check it from the installed app.
4. Settings › SOS and emergency › Medical information: choose a blood type, add a note, Save. Turn on flight mode and hold SOS: it shows at the bottom.
5. Sign out and in again: the medical information is gone.

### 6. Small fixes, batch 2: Decline takes two taps on ride-outs (D76)
**Closed, 30 Dec 2026, by automatic tests:** `rideOutLeader.spec` "the leader accepts one request, declines another and takes a rider off" (two taps, and the line that B can't ask again); `kin.spec` for the one tap on friend requests.

Version 0.6.5 · two accounts

1. A leads a ride-out for everyone, B asks to join. On A, tap Decline once: the button asks for a second tap and a line says that B can't ask again. Tap somewhere else: it goes back.
2. Tap Decline twice: the request is gone. In Friends › Requests, Decline still takes one tap.

### 7. Emergency contacts, without email yet (M6 task 2, RK-089, RK-203, D76)
**Waiting, session 2:** steps 1, 2, 4 and 5; step 3 is proven by `contacts.spec` and `emergency_contacts.test.sql`.

Version 0.6.6 · the Android phone, an iPhone, and two people who agree to get test texts. **Don't call 112**

1. Settings › SOS and emergency › Emergency contacts: add both people. Tap Tell for one: your SMS app opens with the words and a link. Send it.
2. They open the link on their own phone, without RoadKin: the page says who added them, in the language you chose. They tap "I don't want this". Your bell counts, and the contact shows without the number. Adding the same number again is refused.
3. They tap "That was a mistake" on the same page. Now you can add them again.
4. **Several people in one text, on Android and on the iPhone** (they behave differently): turn off Wi-Fi and mobile data, hold SOS, show your position, tap Text all of them. Are both numbers in the SMS app, with the words and the map link? If not, write down what is there instead. Try Text and Call beside one name as well.
5. Send it to the two people who agreed. The map link opens where you are.

### 8. The admin area and its code (M7 task 2, RK-190, D24)
**Waiting, session 4:** the code from the authenticator app, on the way (steps 1 to 3 are done: the admin account exists). The rest is proven by `admin.spec` and `staff.test.sql`.

Version 0.7.0 · the computer, a phone with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password or similar), and your own account

1. Supabase dashboard › SQL Editor, signed in as the owner. Run, with your own address in place of `{your email}` (this goes nowhere in the repo):
   `insert into private.staff (user_id, role) select id, 'admin' from auth.users where email = '{your email}';`
2. In RoadKin on the computer: Settings now has an Admin row at the bottom. Open it, tap Set it up, scan the QR with the authenticator app, type its code. The audit log shows one entry: you added as admin, by "Dashboard, a job or a deleted account". If Set it up says it didn't work: Authentication › Multi-Factor in the dashboard, turn on TOTP, and try again.
3. Your phone, signed in to RoadKin before step 2, is signed out: setting up the code ends your other sessions.
4. Sign in again on the phone and open Settings › Admin: only the code is asked. A wrong code is refused.
5. On an account that isn't staff, open `/roadkin/admin`: Home opens instead.

### 9. Report (M7 task 3, RK-106, RK-223, D74)
**Closed, 30 Dec 2026, by automatic tests:** `report.spec` (all three tests), `reports.test.sql`.

Version 0.7.1 · two accounts, A and B; your admin account from entry 8 to look

1. On B, open A's screen: Report A, pick a reason, add a note, send. Only "Thanks" comes back. A is told nothing.
2. A leads a ride-out for everyone, B joins, A takes B off. On B: the inbox entry "You're no longer on this ride-out" has Report this ride-out, and so has the ride's page, which can't be opened. Both send.
3. In the SQL Editor (no names in the repo): `select context, reason, note, evidence from public.reports order by created_at desc;` shows the reports as sent, with no meeting point in them. Reading them in the admin area comes with task 5.

### 10. 16 or older (M7 task 3, RK-239, D77)
**Closed, 30 Dec 2026, by automatic tests:** `age16.spec` (all tests), `age_16.test.sql`. A new account still meets the question in session 5.

Version 0.7.2 · a phone with your own account, and the app without an account

1. Open RoadKin signed in: before anything else, "Are you 16 or older?". There is no close button; the SOS pill is still there and opens. Answer Yes: the app opens, and the question doesn't come again, also after closing and opening it.
2. On another account you don't need, answer No: "RoadKin isn't for you yet" offers Delete my account (two taps) and Sign out. Try Sign out only, unless that account may go.
3. Signed out, tap Continue as guest: the same question first. No keeps you on Sign in; Yes opens Home.

### 11. Moderation: reports, suspensions and reviews (M7 tasks 4 and 5, RK-108, RK-225)
**Waiting, session 4:** steps 1, 3 and 4. The rest is proven by `moderation.spec`, `moderation.test.sql` and `moderation_queue.test.sql`.

Version 0.7.3 · your admin account from entry 8 on the computer and the Android phone, and a test account B that may be suspended for a day. The function `notify` was redeployed on 18 Dec 2026, so the new kinds also come as a push.

1. On B, ask your account to be friends; accept on yours. On your account, open B's screen and Report B (any reason, a note). Your phone gets "New reports to review" and the bell counts. Tap it: Admin opens and asks for the code.
2. Reports shows B's report: the reason, B's name and nickname, your note, "1 open report". It doesn't say who reported. A report about yourself never shows here (that one would wait for another moderator).
3. Tap Suspend…, pick 1 day, write a reason, Suspend. B's phone gets "Your account is suspended". B's Home shows a card with the reason, until when, and Ask for a review.
4. On B: change the name, post a ride-out, or ask someone to be friends. Each is refused with "Your account is suspended, so you can't do this now". Hold SOS: the sheet opens as always (don't call 112). Blocking and reporting still work.
5. On B: Ask for a review, write a line, Send. The card says it was asked, and the button is gone. Your phone gets "A request to review a suspension".
6. Admin › Suspended accounts: B's suspension comes first, with B's words, and says it was your decision. Tap Keep it. B gets "Your review is done: the suspension stays", and the card says so.
7. Tap Lift early twice. B gets "Your account is no longer suspended"; the card is gone, and B can change the name again.
8. If you have a third account, report B from it within an hour of step 1: no second push about new reports (the same rider reporting the same thing again within a day adds nothing at all). The audit log, at the bottom of Admin, shows the suspension, the review and the report's change, with you as the one who made them.

### 12. Groups for members (M7 task 7, RK-204, RK-224, D53, D71)
**Closed, 30 Dec 2026, by automatic tests:** `groups.spec`, `groups.test.sql`, `groups_app.test.sql`, `groups_privacy.test.sql`; a group report in `moderation.spec`.

Version 0.7.4 · two accounts: A (yours, which is also the moderator from entry 8) and B; both at least 7 days old with a photo. Inviting, answering requests and making a group more open come with task 8, so they are not in this entry.

1. **Before anything else**, in the SQL Editor, put both accounts on the tester list (no names or emails go into the repo): `insert into private.testers (rider_id) select id from auth.users where email in ('{A's email}', '{B's email}');`. Reload the app on both: Home's first row is now **Groups**. An account that isn't on the list doesn't have the row.
2. On B: Groups › Create a group, name "Testa grupa", region Rīga, **Anyone can join**, Create group. The group's page opens: "This group is yours", and B is its only member. (Without 7 days and a photo, the form says a listed group needs both; Invite only would work.)
3. On A: Groups › Find, tap Rīga: "Testa grupa, 1 member". Tap Join: the sheet says members will see your name, photo and nickname, even with a private profile. Join. "You're in the group"; the page lists B as Owner and A as You.
4. On A, tap B in Members: B's screen opens, even if B's profile is private. On B, open the group: A is in Members.
5. On B, create a second group with **Ask to join**. On A, find it and Ask to join, Send request: the page says "Request sent. The owner or an admin decides." Then Withdraw request, Withdraw request: the page says when A may ask again (30 days after asking).
6. On A, in Testa grupa: Report this group, any reason, Send report. Only "Thanks" comes back. B is told nothing.
7. On A, in Admin: the report shows as Group, with "Group: Testa grupa" and B, its owner, as the rider it is about.
8. On A: Leave group, Leave group: back to Groups. On B, reload the group: A is gone from Members.
9. On B: Leave group in both groups. The sheet says "Nobody else is in it: the group will be deleted." Afterwards Find doesn't list them. The tester list stays for task 8.

Progress: step 1 done on 21 Dec 2026 (both accounts on the tester list; Home shows Groups first on both phones).

### 13. The three changes after the decisions review (F12)
**Closed, 30 Dec 2026, by automatic tests:** `moderation.test.sql`, `moderation_queue.test.sql`, `review_changes.test.sql`; `inbox.spec` "a report's outcome says what was decided, and the reporter may ask once for another look"; `RiderScreen.test` (the Block sheet names the groups); `NotificationsScreen.test` (the Groups switch).

Version 0.7.5 · your account A (the moderator), B and a third account C; for step 5, a group like entry 12's that B owns and A is in (do it before entry 12's step 8), with A and B on the tester list

1. On B, open C's screen (B and C friends, or C's profile public) and Report C (any reason). On A, in Admin, tap Dismiss twice. B gets "We looked at your report and took no action", also as a push, and the inbox entry has **Disagree? Ask for another look**. C is told nothing.
2. On B, tap it, write a line, Send: "Sent. A moderator will look again." Tapping it again and sending says it was already asked.
3. On A, in Admin: the report is back, with "The reporter asks for another look", B's words, "Earlier: no action taken", and that you decided it earlier. It never says that B reported it. Suspend C for 1 day: B's entry now says "We looked at your report and took action" (one entry, not two). Then lift C's suspension in Suspended accounts.
4. At the bottom of Admin, the audit log shows your two decisions on the report and the suspension; none of its entries name B.
5. On A, open B's screen and tap Block this rider: the sheet says "You'll also leave Testa grupa, as you're blocking its owner." Cancel. On B, open A's screen, Block this rider: "{A's name} will also leave your group Testa grupa." Cancel. Block nobody.
6. Settings › Notifications on A and B: a **Groups** switch, with the line that a group becoming more open always comes. On C, which isn't on the tester list, there is no Groups switch.

### 14. Groups for owners and admins (M7 task 8, RK-222)
**Closed, 30 Dec 2026, by automatic tests:** `groupsAdmin.spec`, `groups_admin.test.sql`; the Groups switch in `review_changes.test.sql`. That a push arrives at all is session 4.

Version 0.7.6 · two accounts on the tester list, A and B, friends, both at least 7 days old with a photo; your phone with notifications on for at least one of them

1. On B: create "Testa grupa 2" with **Ask to join**. On A: find it and Ask to join. B gets "A asks to join Testa grupa 2" (a push, and in the inbox); Home's Groups row on B shows a gold 1. B's group page shows "1 rider asks to join" on top.
2. On B: Accept. A gets "You're in the group: Testa grupa 2"; B's pill is gone. A is in Members.
3. On B: Manage A, Make admin. On A, the group's page says "You have admin rights here", there is no Manage on B, the owner, and no "Who can get in".
4. On B: create an **Invite only** group "Testa grupa 3", Invite friends: A is offered; Invite. A gets "B invited you to Testa grupa 3"; Groups › Invitations shows it with B's name. On B, the group's page lists A under Invited, with Cancel invite. On A: Accept.
5. On B, in Testa grupa 3: Who can get in, Change, Anyone can join: the sheet says every member is told and it applies in 24 hours. Save: "Members are told. It applies on" tomorrow's date. A gets "Group becoming more open: Testa grupa 3", and the group's page offers Leave.
6. On B: Manage A, Remove from group, Remove. A is told nothing; the group is gone from A's list. Then invite A again, A accepts, and B bans A (Ban from group, the red button): again nothing for A.
7. On B: Settings › Notifications, turn Groups off, and repeat step 1 with A in a new group: the inbox gets it, the phone doesn't. Turn it back on.
8. Clean up: on B, leave both groups (the last one out deletes each).

### 15. A group's name, description and photo (M7 task 9, part 1, RK-204)
**Closed, 30 Dec 2026, by automatic tests:** `groupsAdmin.spec` "the owner edits the name, what it is about and the photo" and "taking the photo down deletes the file; only the owner edits", `group_details.test.sql`.

Version 0.7.7 · two accounts on the tester list, A and B, both at least 7 days old with a photo

1. On A: create a group with **Ask to join**. On its page, tap Edit group: change the name and what it is about, Choose photo from the phone's gallery, Save. The page shows the new name and the photo in its round badge.
2. On B: Groups › Find, the group's row shows the photo; open it: the page too. Ask to join and, on A, Accept: B still sees it as a member.
3. On B, open `/roadkin/groups/<the group's id>/edit` (the address from A's edit screen, with B's account): "Only the group's owner can change its name, description and photo."
4. On A: Edit group, Remove photo, Save: the badge shows the initials again, also for B after a reload.
5. Clean up: leave the group on both.

### 16. A moderator resets part of a group, and the owner asks for a review (M7 task 9, part 2, RK-223, RK-225)
**Closed, 30 Dec 2026, by automatic tests:** `moderation.spec` "a group report names the part; the moderator resets it with a reason, and answers a review", `groupsAdmin.spec` "the owner reads why a moderator changed the group, and asks once for a review", `group_resets.test.sql`.

Version 0.7.8 · your account A (the moderator), B (on the tester list) and a third account C; B owns a listed group with a photo, as in entry 15

1. On C: find B's group, Report this group: "What is wrong" offers its name, description (if it has one) and photo; choose its name, a reason, Send.
2. On A, in Admin: the report shows "Reported: Name" and the photo. Reset part…, Name is chosen, write a reason, Reset. C gets "We looked at your report and took action". B gets "A moderator changed your group", also as a push, and the group is now called # and six characters.
3. On B, the group's page shows "A moderator changed the group's name" with your reason. Ask for a review, write a line, Send; asking again isn't offered.
4. On A, in Admin: "Group changes to review" shows the old name, your reason and B's words, and that you made the change. Put it back: B gets "Your review is done", and the old name is back.
5. Repeat 1 and 2 for the photo: the group shows its initials. The audit log, at the bottom of Admin, has the resets as yours. Clean up: B leaves the group.

### 17. Group rides (M7 task 10, RK-204)
**Closed, 30 Dec 2026, by automatic tests:** `rideOuts.spec` "a member plans a group ride from the group: only its members see it", `group_rides.test.sql`.

Version 0.7.9 · two accounts on the tester list, A and B, in one group (as in entry 12), and a third account C who is A's friend but not in the group

1. On A, open the group's page: "Group rides" with Plan a group ride. Tap it: the form says only the group's members see the ride and they join without asking; there is no "Who can see it". Post a ride for tomorrow: you're back on the group's page, and the ride is listed.
2. On B: "A plans a group ride" arrives, also as a push (Settings › Notifications › Groups on). Open it: Join puts B on the ride at once, with the meeting point.
3. On C (A's friend, not in the group): the ride is nowhere, neither in Ride-outs near you nor by its link.
4. On B, Ride › Ride-outs near you with a far-away place: the group ride is still listed.
5. On B: leave the group. B is off the ride, and it can no longer be opened. On A, plan a second group ride; B rejoins the group (invite again), joins it; then A removes B: B is off it again. If B plans a ride and A removes B, B's ride is cancelled and its riders are told.
6. Clean up: leave the group on both.


### 18. Group chat in the app (M7 task 12, part 1, RK-205)
**Waiting, session 7:** step 2, on the way. The rest is proven by `chat.spec` and `group_chat.test.sql`.

Version 0.7.10 · two accounts on the tester list, A and B, in one group (as in entry 12), on two phones; B an admin of the group for step 5

1. On A, Home shows Chat under Friends. Open it: the group's chat is listed. Open it: "Say hello…" in an empty chat, the message field at the bottom, no tab bar, and SOS still at the top.
2. On A, write two lines (a line break between them) and send. On B, with the chat open, the message appears within a few seconds without a reload, under A's name. On B's Home, before opening it, Chat shows a gold number; after opening it, none.
3. On B, press and hold A's message: Copy, Report and, for an admin, Delete. Copy, and paste it somewhere: the text is there with its line break.
4. On A, press and hold A's own message: Delete, then Delete for everyone. Both phones show "Message deleted" in its place.
5. On B (admin), delete one of A's messages: both phones show "Message deleted".
6. On B, report one of A's messages: the sheet says what moderators will see. Send it. (What a moderator sees comes with part 3.)
7. On A, tap Mute: it says Unmute, and the chat list says Muted, with no gold number for it on Home.
8. On the group's page, Chat opens the same chat. On A, leave the group: the chat is gone from the list, and an open chat says it can't be opened.

### 19. Chat notifications (M7 task 12, part 2, RK-205)
**Waiting, session 7:** steps 2 and 6. The 10 minutes, Mute and the Groups switch are proven by `chat_push.test.sql`.

Version 0.7.11 · two accounts on the tester list, A and B, in one group (as in entry 12); A on a phone with Settings › Notifications › Notifications on this phone on, and Groups on. About 30 minutes, most of it waiting.

1. On A: Settings › Notifications: the Groups line now mentions chat messages. Close RoadKin completely.
2. On B, write "1" in the group's chat. Within a few seconds A's phone shows "New messages in" and the group's name: no text, no name. Don't tap it.
3. On B, write "2" and "3" at once. No new push on A. About 10 minutes after the first, one more comes in its place. Tap it: the chat opens, with 1, 2 and 3. Close RoadKin.
4. On A: Mute the chat, close RoadKin. Ten minutes after step 3, on B, write "4": no push on A, also not 10 minutes later. Unmute.
5. On A: Settings › Notifications, turn Groups off. On B, write "5": no push. Turn Groups back on, open the chat to read it, close RoadKin.
6. On A: Ride › Start ride, close RoadKin. On B, write "6" and "7": no push. On A, open RoadKin without opening the chat and tap End ride: one push says "2 messages while you rode". Tap it: Chat opens.

### 20. A moderator deletes a reported message (M7 task 12, part 3, RK-225)
**Waiting, session 4:** step 3's push. The rest is proven by `moderation.spec`, `chat.spec` and `message_removals.test.sql`.

Version 0.7.13 · your account A (the moderator from entry 8) and B, both on the tester list and in one group, on two phones; B with notifications on. The function `notify` must have been redeployed after the merge.

1. On B, write a message in the group's chat. On A, press and hold it, Report, any reason, Send.
2. On A, in Admin: the report shows as Message, with "Group chat:" and the group's name, the message and the ones before it, the reported one marked. Tap Delete message…, write a reason, Delete: "Deleted. The writer is told."
3. On B: a push "A moderator deleted your message in" and the group's name. Tap it: the chat opens, and the message says "Removed by a moderator", as it does on A. Only B has Why? under it: tap it. The reason shows; write a line, Ask for a review.
4. On A, in Admin: Deleted messages to review shows the message as it was, the reason and B's words, and that you deleted it. Tap Put it back: the message is back on both phones, and B gets "Your review is done: your message in … is back".
5. Repeat steps 1 to 3, then on A tap Keep it deleted: B gets "… stays deleted", and Why? says so.

### 21. Direct messages between friends (M7 task 13, RK-105, RK-247)
**Waiting, session 3:** steps 3 and 6. The rest is proven by `chat.spec` and `direct_messages.test.sql`.

Version 0.7.15 · two accounts on the tester list, A and B, friends, on two phones; B with notifications on. The function `notify` must have been redeployed after the merge.

1. On A: Settings › Privacy has a Messages section: Direct messages, on, "Only your friends can write to you. Off: nobody can."
2. On A, open B's screen from Friends: Message is under "You're friends". Tap it: the chat with B opens, with B's photo and name at the top, which open B's screen. Write a line.
3. On B: within a few seconds a push "New messages from" and A's name, without the text. Home › Chat lists the chat under A's name with a gold number. Open it and answer: A sees it arrive without a reload.
4. On B: Settings › Privacy, Direct messages off. On A, the chat says "You can't write here right now" where the field was, and B's screen has no Message; B's chat says the same. Turn it back on: both can write again.
5. On A: Remove friend (B), two taps. The chat is gone from B's list, and B's open chat says it can't be opened. On A it stays, read-only, for 30 days: press and hold one of B's lines, Report, Send: only "Thanks" comes back. Then become friends again.
6. On B, write a line to A. On A, open B's screen, Block this rider, Block. A still has the chat, read-only, with B's line in it, and can report it as in step 5; on B the chat is gone. Unblock B and become friends again, for the other entries.

### 22. Sign in's background clip
**Closed, 30 Dec 2026, by automatic tests:** replaced by entry 94, which looks at the same clip after its last change; `LoginBackground.test` covers Reduce motion and a clip that can't load.

Version 0.7.17 · an Android phone and an iPhone, signed out (or a private tab)

1. Open Sign in: the ride clip plays behind it, without sound, and loops. The title, the fields and "Emergency? Call 112" are easy to read.
2. iPhone: in the installed app too. With Low Power Mode on, the first frame stays still instead (the phone doesn't let it play), which is fine.
3. Turn on Reduce motion (iPhone: Settings › Accessibility › Motion; Android: Remove animations) and open Sign in again: only the still picture.
4. Install the app on a phone that never opened it, turn on flight mode and open it: Sign in shows without the clip, on the dark background.

### 24. Report a rider found by nickname
Version 0.7.19 · **Passed, 23 Dec 2026**: B reported C by nickname and got "Thanks" (22 Dec). That first push didn't arrive because the phone's push registration had ended on the phone; with notifications turned on again, C reported B the same way and the push came within a second (23 Dec). The test reports were then deleted · two test accounts that aren't friends, B and C; C private, findable by nickname (the default)

1. On B: Friends › Find, type C's full nickname and open C's card. Report C, any reason, note "Test", Send: only "Thanks" comes back, not "This can't be reported any more".
2. Your phone (the moderator's) gets "New reports to review", unless another one came within the hour.

### 25. Staff type the code again after 12 hours (D80)
**Closed, 30 Dec 2026, by automatic tests:** `admin.spec` "a code typed more than 12 hours ago is asked for again", "one typed 11 hours ago opens the area without asking" and "an admin area left open closes when the code is 12 hours old", `staff_second_factor.test.sql`.

Version 0.7.20 · the admin account on the phone, with the authenticator app

1. Open Settings › Admin more than 12 hours after you last typed the code there: it says "It's been more than 12 hours since you typed the code". Type it: the admin area opens.
2. Swipe the app away, open it again and go to Admin: it opens without asking, within the 12 hours.
3. Leave the admin area open: 12 hours after the code, it closes by itself and asks for a new one.

### 26. Groups and chat for every rider who is 16 or older (D79)
**Closed, 30 Dec 2026, by automatic tests:** `groups_for_everyone.test.sql`, `admin.spec` "an admin closes groups and chat to the tester list and opens them again", `groups.spec` "Groups waits on Home until it is open to the rider".

Version 0.7.21 · an account that isn't on the tester list and has said it is 16 or older (C), a friend of it on the tester list (B), and the admin account with its code

1. On C: Home shows Groups and Chat under Friends. Groups: Create a group works, and Find shows B's groups that anyone may find.
2. On B: invite C to a group. C accepts and writes a line in its chat; B sees it arrive.
3. On C: open B's screen from Friends. Message is there; write a line, and B gets it.
4. On the admin account: Settings › Admin, enter the code. "Groups and chat open to everyone" is on. Turn it off: the line under it now begins "Off: only riders on the tester list", and the audit log shows "Changed · app_switches".
5. On C, reload: Home has no Groups or Chat, and C can't write in the group's chat or to B. Their messages are still there.
6. On the admin account, turn it on again. On C, reload: Groups and Chat are back, and C can write again.

### 27. Admin warns when reports can't reach your phone
**Closed, 30 Dec 2026, by automatic tests:** `admin.spec` "staff with no phone for notifications are told reports can't reach them" and "with a phone, nothing is said"; `PushWatcher.test` (registers again by itself).

Version 0.7.22 · the admin account, on the phone and on a computer

1. On the phone: Settings › Notifications, turn off Notifications on this phone.
2. On the computer: Settings › Admin, enter the code. At the top: "New reports can't reach you", and a Notifications button that opens Settings › Notifications. (If the computer gets notifications too, the warning rightly stays away: turn them off there as well for this step.)
3. On the phone: turn notifications on again. On the computer, open Admin again: the warning is gone.
4. Nothing else to do: if the phone ever loses its registration again while notifications are allowed, it registers again by itself the next time RoadKin opens or comes back to the screen, and Admin shows no warning.

### 28. Add bike asks for fewer fields (D81, small-fixes batch F9)
**Closed, 30 Dec 2026, by automatic tests:** `garage.spec` "a rider adds a first bike with few fields: it is Main; engine size and odometer come later".

Version 0.7.23 · any account

1. Home › Garage › Add bike: only Manufacturer, Model and Type, with no Engine size or Odometer. Save it: the bike's page opens.
2. On the bike's page, Odometer says "Not entered yet". Type a New reading and save it.
3. Edit bike has Engine size. Fill it in and save: the line under the bike's name shows the type, the cc and the km.
4. A bike you added before still shows its engine size and km as before.

### 29. The Garage shows each bike's next service (M8 task 4, part 1, RK-168)
**Closed, 30 Dec 2026, by automatic tests:** `garage.spec` "the Garage shows each bike's next service (M8 task 4)".

Version 0.7.24 · an account with a bike that has a service item and an odometer reading

1. Home › Garage: under the bike's name, "Next:" and the item, with how many km or until when, as on Home's card. It is yellow when the service is soon or due.
2. A bike with no service items (or none with an interval) shows no "Next:" line.

### 30. A push when a service is due (M8 task 4, part 2, RK-169)
**Waiting, session 7:** set up at the end, looked at the next morning. The rest is proven by `service_due.test.sql` and `garage.spec`.

Version 0.7.25 · an account with a bike, on a phone with notifications on

1. Settings › Notifications: a Garage heading with Service reminders, on.
2. On the bike's page, add a service item that is already due, for example Oil, every 12 months, last done more than a year ago.
3. The next morning by about 08:10: a push "Service due on your" and the bike's name. Tap it: the Garage opens, and the bike shows "Next: Oil". The inbox has the same line.
4. On the bike's page, mark Oil done: the inbox entry goes.
5. Settings › Notifications, turn Service reminders off, and make another item due: the next morning the inbox gets it, but no push comes.

### 31. Admin › Partners (M9 task 1, part 2a, RK-189)
**Closed, 30 Dec 2026, by automatic tests:** `admin.spec` "an admin adds a partner, publishes it with both texts, and deletes it", `partners.test.sql`.

Version 0.7.27 · the admin account, with the code

1. Settings › Admin: under Content, Partners. It opens an empty list with Add partner.
2. Add partner: pick Bike service, a name, Published, and Save: it says the description is needed in English and Latvian. Write both, pick the languages spoken, Save: "Partner saved.", and the list shows it as Bike service · Published.
3. Open it, change the phone, Save. The audit log shows "Added · partners" and "Changed · partners".
4. Open it, Delete partner, then Tap again to delete: the list is empty again.

### 32. Pick back for SOS (D82, M6 task 6, part 3)
**Waiting, session 1:** one tap at the end; the rest is proven by `sosDispatch.spec` "one tap picks a rider back, never by itself (D82)" and `sos_pick_back.test.sql`.

Version 0.7.28 · two accounts, A and B, friends, B with notifications on

1. On A: Who gets my SOS, Pick B. On B: the push "A picked you to get their SOS"; tap it. Riders who may alert me opens, and A's row has "Also pick A to get my SOS". Nothing else changed: in Who gets my SOS on B, A isn't picked.
2. On B: tap "Also pick A to get my SOS". "A gets your SOS and is told." A's row now says "You get their SOS · A gets your SOS", without the button. On A: the push "B picked you to get their SOS".
3. On A: Riders who may alert me, Say no to B. On B: A's row says "A said no to your SOS".

### 33. The engine size on the bike's page (small-fixes batch F9)
**Closed, 30 Dec 2026, by automatic tests:** `garage.spec` "the engine size is added and changed on the bike's page, by the odometer (F9)".

Version 0.7.29 · any account with a bike that has no engine size

1. Open the bike's page: in the Odometer card, under the odometer, a field "Add engine size". Type 20 and Save engine size: it says the size must be from 49 to 3000 cc.
2. Type 1084 and Save: "Engine size saved.", the card shows 1,084 cc, and the line under the bike's name has it too. The field is now "Change engine size".
3. Edit bike still has Engine size, with the new value; Add bike still has neither engine size nor odometer.

### 34. A partner's logo (M9 task 1, part 2b, RK-189)
**Closed, 30 Dec 2026, by automatic tests:** `admin.spec` "a partner's logo: added once it is saved, without metadata, and removed".

Version 0.7.30 · the admin account, with the code, and a picture on the phone

1. Admin › Partners › Add partner: under the name, "Save the partner first, then add its logo."
2. Save a partner, open it: "No logo yet." Add logo, pick a picture: "Logo saved." and the logo shows.
3. Change logo, pick another: the new one shows. Remove logo: "Logo removed." and "No logo yet." again.

### 35. A partner's places (M9 task 1, part 2b, RK-189)
**Closed, 30 Dec 2026, by automatic tests:** `admin.spec` "a partner's place: an address, a point on the map and opening hours", `partner_place_points.test.sql`.

Version 0.7.31 · the admin account, with the code

1. Open a saved partner: Places says "No places yet." Add place.
2. Save without anything: it asks for the address, then for a point on the map. Pick on the map, Use this point.
3. Monday opens 09:00, closes 18:00; Saturday 18:00 to 00:00. Save: "Place saved.", and the partner's page lists the address.
4. Open it again: the hours are as typed. Delete place, Tap again to delete: the list is empty again.

### 36. The quest editor: themes and a quest's details (M9 task 3, part 3a, RK-187)
**Closed, 30 Dec 2026, by automatic tests:** `admin.spec` "an admin adds a theme, then a draft quest in it, and deletes the draft", `quests.test.sql`.

Version 0.7.33 · the admin account, with the code

1. Settings › Admin › Content: Quests. It says there are no themes yet.
2. Add theme: a short name with a space is refused. Type coast, the name in English and Latvian, pick an icon, Published, Save: the theme is listed.
3. Add quest: points 40 are refused; pick the theme, points 150, titles in English and Latvian, Hard, Save: "Quest saved." and the quest opens as a Draft.
4. Delete draft, Tap again to delete: the list says there are no quests yet. The audit log shows the theme and the quest added, and the quest deleted.

### 37. A quest's route from a GPX file (M9 task 3, part 3b, RK-187)
**Closed, 30 Dec 2026, by automatic tests:** `admin.spec` "a draft quest's route comes from a GPX file and shows on the map", `gpx.test`.

Version 0.7.34 · the admin account, with the code, and a GPX file of a ride in Latvia (from any route planner, not a rider's own track)

1. Open a draft quest: Route says "No route yet." Add from a GPX file, pick the file: "Route saved.", the route shows on the map with its km, and the button now says Replace from a GPX file.
2. A GPX of a route outside the Baltics is refused: "That route leaves the Baltics."

### 38. A quest's checkpoints, and publishing it (M9 task 3, part 3c, RK-187)
**Closed, 30 Dec 2026, by automatic tests:** `admin.spec` "a quest gets a checkpoint on the map, then is published, and can be archived", `quests.test.sql`.

Version 0.7.35 · the admin account, with the code, and a draft quest with its title in English and Latvian and a route

1. On the quest: Publish quest, then Tap again to confirm: "Add at least one checkpoint first."
2. Add checkpoint: name and photo rule in English and Latvian, Pick on the map, 100 m, Save: the list shows "1." and its name, and its pin is on the route.
3. Publish quest, Tap again: "Quest published.", Add checkpoint is gone, and the quest is Published. Archive quest, Tap again: "Quest archived."

### 39. A quest's new version, moving checkpoints and its cover (M9 task 3, part 3d, RK-187)
**Closed, 30 Dec 2026, by automatic tests:** `admin.spec` "a published quest is copied as a new version, its checkpoints moved and a cover added", `quest_versions.test.sql`.

Version 0.7.36 · the admin account, with the code, and a published quest with two checkpoints

1. Open the published quest: no arrows beside its checkpoints. Copy as new version: a draft opens, saying it is a new version and that publishing it archives the one it replaces.
2. In the draft, move the second checkpoint up: the list shows it first. Add cover, pick a landscape photo: "Cover saved." and it shows.
3. Publish the draft: it is published, and the old quest is now Archived in the list.

### 40. A quest's history (M9 task 3, part 3d, RK-187)
**Closed, 30 Dec 2026, by automatic tests:** `admin.spec`, the History part of the same test as entry 39's.

Version 0.7.37 · the admin account, with the code, and a quest changed a few times

1. Open the quest: under its cover, History lists what was changed (the quest or a checkpoint), when, and by "You".

### 41. The Quest tab: quests to take (M9 task 4, part 1, RK-139, RK-144)
**Closed, 30 Dec 2026, by automatic tests:** `quests.spec` "a rider takes a thematic quest: its card, then its page with the route and checkpoints", "a quest that isn't published can't be opened by a rider" and "an admin's preview of a draft lists every stop, with nothing to check in at".

Version 0.7.38 · any account, and a published thematic quest (made in the admin area)

1. Quest tab: Take a quest with Thematic and Partners; Create own quest with "Coming soon"; Challenges as Soon.
2. Thematic: the quest's card with its cover, theme, km, checkpoints, points and (if set) Beginner-friendly. A draft quest is never listed.
3. Open it: the summary, the route in cyan with the checkpoints on it, and each checkpoint numbered with its photo rule and hint. There is no Start quest yet.
4. On the admin account, a draft's Preview opens the same page with a note that riders don't see it yet.

### 42. Distance from you on the Quest tab (M9 task 4, part 2, RK-139, RK-144)
**Closed, 30 Dec 2026, by automatic tests:** live since 0.7.39; `quests.spec` "distance from you: asked on a tap, worked out on the phone, nearest quest first" and "a rider who keeps location off is told so and still sees the quests".

Version 0.7.39 · any account, two published thematic quests far apart, and the phone outdoors or by a window

1. Quest › Thematic: the note says how far each quest starts can be shown, and Use my location. Tap it and allow location: each card says "N km from you" (or "Less than 1 km from you"), the nearest first.
2. Open a quest: each checkpoint says how far it is from you, and the map's pins carry the checkpoints' numbers 1, 2, 3.
3. In the phone's settings, turn location off for the browser or the app, open the list again and tap Use my location: "Location is off for RoadKin in this phone's settings." and the quests are still listed.

### 43. Location pins in direct messages (M9b tasks 1 and 2, D83, RK-205)
**Waiting, session 3:** steps 2 and 3. The rest is proven by `chatPins.spec` and `chat_pins.test.sql` (the place goes after 3 hours); the log check is Claude Code's, after the session.

Version 0.7.41 · two accounts that are friends, two phones, one outdoors or by a window

1. On phone A, open the chat with B: a pin button is beside the message field. Tap it: the sheet says B sees where you are for 3 hours and that it is one reading. Nothing else happens until Find my position; allow location if asked.
2. A map shows where you are, with "Accurate to about N m". Send location: the chat shows "Shared location", "Shown until" a time 3 hours on, and no Directions.
3. On phone B, open the chat: A's pin with its accuracy, the time and Directions, which opens the phone's maps app at A's place. Home › Chat says "Location shared" for the chat.
4. On phone A, long-press the pin: no Copy; Delete, Delete for everyone. On phone B the pin now says "Message deleted".
5. Send another pin and wait 3 hours (or check the next day): on both phones it says "Location shared (no longer shown)", and B has no Directions.
6. Log check (Claude Code, `supabase logs --remote`): around the send, no log line holds the coordinates; the push to B says only "New messages in" and the name.

### 44. Pins and photos switch in Admin (M9b task 6, part 1, D83)
**Closed, 30 Dec 2026, by automatic tests:** `admin.spec` "an admin turns pins and photos in direct messages off, and on again", `chatPins.spec` "no Share my location while its switch is off", `chat_extras_switches.test.sql`.

Version 0.7.43 · the admin account (with its code), and two friend accounts on two phones

1. In Admin, after the code: a section "Pins and photos in chat" with "Location pins and photos in direct messages", on.
2. Turn it off: it says new pins and photos can't be shared in direct messages, and that text still works.
3. On phone A, open the chat with B again: no pin button beside the message field. A text message still sends.
4. In Admin, turn it on again; on phone A, reopen the chat: the pin button is back. Admin › Audit log shows both changes, with your name.

### 45. Reported pins and photos for moderators (M9b task 6, part 2, D83)
**Waiting, session 4:** steps 1 and 2, if there is time (`reported_photos.test.sql`, `chat_pins.test.sql`). **Steps 3 to 5 wait for Supabase Pro**.

Version 0.7.44 · two friend accounts, and a moderator or admin account with its code; steps 3 and 4 only once photos are live (after Supabase Pro)

1. On phone A, share a location pin with B. On phone B, long-press it and Report it.
2. In Admin as a moderator: the report shows "A location was shared (the report keeps only that)", and nothing of where.
3. Once photos are live: A sends B a photo; B reports it. In Admin the report says opening it is written to the audit log; nothing of the photo shows yet. Open the photo: it shows; Close the photo. Admin › Audit log (as an admin) shows "Opened · reports" with your name and the time. Delete the photo with a reason: on phone B it says removed by a moderator.
4. On phone A, ask for a review of the removal. In Admin (another moderator if there is one) the review can open the photo; Put it back: on phone B the photo is there again.
5. Check (Claude Code): the link the app got stops working after 60 seconds, and the function's log lines name no report or file.

### 46. Checking in at a quest's checkpoint (M10 tasks 1 and 2, RK-176, RK-145)
**Waiting, session 8:** steps 3 to 5. The admin's part is proven by `admin.spec`; step 6 is Claude Code's, after the session.

Version 0.8.1 · the admin account, and a rider's phone outdoors near a place the admin picks

1. In Admin › Quests, make a test quest with two checkpoints, one where you will be (radius 200 m) and one elsewhere, and publish it.
2. On the phone, open the quest: under the map it shows the first stop with Take photo (0.9.17; no list of all stops).
3. Check in at the one elsewhere: allow the camera; the viewfinder shows the photo rule and there is no way to pick a photo from the gallery. Take photo, allow location: it says how many metres away you are and to get within 200 m.
4. At the near one, Check in and Take photo: "Checked in at …". The camera light goes off. The quest comes back by itself: "1 of 2 done", and the stop is under Done.
5. Close the app and open the quest the next day: the check-in is still there.
6. Check (Claude Code): the check-in keeps only the distance and accuracy, the photo is in the rider's own folder, and it has no location or camera details.

### 47. Points and levels (M10 task 3, RK-180, RK-181, RK-229)
**Closed, 30 Dec 2026, by automatic tests:** `checkins.spec` "the last checkpoint completes the quest", `points.spec`, `points.test.sql`.

Version 0.8.2 · after entry 46, with the same test quest and phone

1. Check in at the test quest's last checkpoint: the screen says the quest is complete and "+100 points" (the quest's points).
2. Home › Progress: Level 2, "Throttle Tester", a gold bar with "100 of 300 points", the balance 100, "100 this year", and a history row with the quest's name and +100.
3. How points work: what earns points, levels, and the six rules.
4. As a guest (signed out), Progress says to sign in to earn points.
5. Check (Claude Code): one quest row in the ledger for that run, and nothing can change or delete it.

### 48. The quest card (M10 task 4, RK-177, RK-142)
**Waiting, session 8:** step 3. The rest is proven by `questCard.spec`.

Version 0.8.3 · after entry 47, the phone that completed the test quest

1. On the completed quest's page, Make a quest card: the card shows your check-in photos, the quest's name, the day you completed it, its checkpoints and points, and RoadKin; no map.
2. Story, then Post: the card changes shape.
3. Share: the phone's share sheet offers the picture; share it to yourself (a messaging app) and open it: it is sharp.
4. Download (on a computer, or where Share isn't offered): the picture is saved.

### 49. Reviewing flagged check-ins (M10 task 5, RK-191)
**Closed, 30 Dec 2026, by automatic tests:** `checkin_review.test.sql`, `moderation.spec` "flagged check-ins: the moderator sees them, opens a photo, approves one quest and rejects another", `inbox.spec` "a review of the rider's check-ins opens the quest; a rejected one says why", `checkins.spec` for the quest's page.

Version 0.8.4 · the owner approved its migration on 25 Dec 2026 · a rider's phone with notifications on, and a moderator account with its code

1. As the rider, check in at a test quest's checkpoint, then within a few minutes at one of another test quest more than 1 km away (far enough that no motorcycle covers it in that time): the second quest's page says "Waiting for review".
2. In Admin as a moderator: Check-ins to review shows the rider, the quest and the check-in with "Travel: … km from the rider's previous check-in, … min before", and no speed. Open the photo: it shows; Admin › Audit log has the opening.
3. Reject with a reason. The rider's phone gets a push, "Your check-ins at … weren't counted", without the reason; tapping it opens the quest. The inbox entry and the quest page show the reason, and that stop as the next one; take its photo again: the quest completes and pays.
4. Another flagged quest: Approve, then Approve: it pays its points. The rider gets "Your check-ins at … were approved" as a push and in the inbox; the quest shows complete, and Progress has its points.
5. Nothing to see on the phone for the photo rule: a rejected check-in's photo goes 30 days after the decision (the database tests check it). After the deploy, Claude Code's dry run of the cleanup function found nothing in use.

### 50. Admin › Badges (M11 task 1, RK-188)
**Closed, 30 Dec 2026, by automatic tests:** `admin.spec` "an admin adds badges; a published one keeps what earns it", `badges.test.sql`.

Version 0.8.6 · an admin account with its code

1. Admin › Badges: it says badges never reward speed. Add a badge for one completed quest, 50 points, Published: it is listed under Quests with "Published · 50 points".
2. Open it again: Points, Earned for and the days can't be changed, and there is no Delete; change its English name and save: that works.
3. Add a limited edition for bikes: Points can't be set and the note says those badges pay no points; days 6 apart are refused, 7 apart are saved. It is listed under Limited edition. Delete it while it is a draft.
4. On a rider's phone nothing shows yet: the rider's Awards come with the next part.

### 51. Awards on Progress (M11 task 1, RK-182, RK-230)
**Closed, 30 Dec 2026, by automatic tests:** `badges.spec` (all tests), `badges.test.sql`.

Version 0.8.7 · a rider's phone, and an admin account with its code for step 1

1. As the admin, publish two badges in Admin › Badges: one for one completed quest (50 points) and one for a bike in the Garage.
2. As a rider who has completed a quest and has a bike: open Progress. "2 new badges" opens once with both medals and +50 points; close it, reopen Progress: it doesn't come back.
3. Awards shows "2 of 2 earned", the medals in their categories; tap one: its sheet says how it was earned and when. The points history has "Badge: …" with +50.
4. As the admin, add a badge for 5 check-ins: on the rider's phone it is dimmed, with "N of 5", a bar and Show me how, which opens Quest.
5. Nothing opens on Home or after a check-in: the moment waits for Progress.

### 52. Friend challenges (M11 task 2, RK-151–153, RK-146)
**Closed, 30 Dec 2026, by automatic tests:** `challenges.spec`, `friend_challenges.test.sql`.

Version 0.8.9 · two riders' phones (A and B), friends with each other, B with notifications on

1. As A, open a published test quest: Challenge friends. Pick B, 3 days, Challenge 1 friend: "Challenge sent." and Quest › Challenges shows "Your challenge".
2. On B's phone: a push "A challenges you: …"; tapping it opens Challenges with the invitation, which says "Riders in this challenge will see your progress in it." (from 0.9.2; in Latvian and Russian too). Accept.
3. On A's phone: the challenge lists A and B with their checkpoints, alphabetically, and nothing about B's other quests, km or times.
4. As B, check in at all the quest's checkpoints: B shows "Done in time" on both phones, and B's Progress has +50 points from the challenge.
5. As B, Ride it together: the ride-out form starts with the quest's title as the destination (don't post it).
6. As A, challenge B again on another quest, and as B decline: A sees nothing about the decline.

### 53. Official challenges (M11 task 3, RK-186, RK-188)
**Closed, 30 Dec 2026, by automatic tests:** `admin.spec` "an admin adds an official challenge; once published its goal stays", `challenges.spec` "official challenges come first: the goal, what it pays, and Join; progress on Ride too", `official_challenges.test.sql`.

Version 0.8.11 · an admin account with its code, and a rider's phone

1. As the admin, Admin › Badges: add a badge "Earned for: Finished an official challenge", published. Admin › Challenges: add one for 2 completed quests, from 3 days ago to 3 weeks from now, 100 points, with that badge, Published. Open it again: the goal, days and points can't be changed.
2. On the rider's phone, Quest › Challenges starts with "From RoadKin": the challenge with its goal, +100 points, the badge, and how far the rider already is (quests completed since its first day count). Join: "You're in. What you did since … counts."
3. The Ride tab shows "Your challenges" with it and how far.
4. Complete quests until the goal: it shows Done, Progress has +100 points and the badge (with the New badge moment there).

### 54. Swiping between the main tabs (D84, small-fixes batch F9)
**Waiting, session 10:** steps 1, 2 and 4. The rest is proven by `tabSwipe.spec`.

Version 0.9.1 · a phone with the installed app (best an Android phone, for its back gesture)

1. On Home, swipe left across the middle of the screen: Quest slides in from the right. Keep going: Ride (nothing starts), Map, Pitstop; one more swipe does nothing. Swipe right back to Home.
2. Scroll the Ride tab up and down, even a little crooked: it scrolls and stays on Ride.
3. On Ride, swipe along the Short · Long chips: the tab stays.
4. Swipe in from the screen's left edge (Android's back gesture): it goes back as before, not to a tab.
5. Open a quest, Settings or a chat and swipe sideways: nothing happens.
6. Hold SOS: it opens as before.
7. With "Remove animations" (Android) or "Reduce motion" (iPhone) on, a swipe changes the tab without sliding.

### 55. Pitstop's Services (M12 task 2, part 1, RK-192–194, D58)
**Closed, 30 Dec 2026, by automatic tests:** `pitstop.spec` (all tests), `partners.test.sql`.

Version 0.9.3 · a phone with the installed app, signed out first; an admin account for step 6

1. Signed out, open Pitstop: Services lists Places to eat, Places to stay, Shops and Service with their counts, and no OpenStreetMap credit (it is at the end of each list since 0.9.16).
2. Places to eat: it asks where to look from. Use my location (allow it): the 50 nearest, each with its distance, "From OpenStreetMap" above them and the credit at the end.
3. Open one: its name, distance, opening hours if it has them, Call / Directions / Website as it has them, the out-of-date note and the credit. Directions opens the phone's maps app at the place.
4. Back, Choose on the map: pick Sigulda; the list now starts near Sigulda.
5. Shops: a short list by name (or nearest first once location is on), the same credit.
6. As the admin, publish a test partner in Places to stay with a place and opening hours (and a draft partner in Moto schools): Places to stay now shows the partner instead of OpenStreetMap places, without the credit; its page has the description, languages, Call, Website, the week's hours and Directions; Moto schools stays hidden. Unpublish both afterwards.

### 56. Pitstop's Top (M12 task 2, part 2, RK-194, D61)
**Closed, 30 Dec 2026, by automatic tests:** `pitstopTop.spec`, `pitstop_top.test.sql`.

Version 0.9.4 · two riders' phones (A and B, friends), each with a completed test quest this month

1. Signed out, Pitstop › Quests: the quests completed most in 30 days, with places and counts ("5 times"), nothing about km or time. Riders asks to sign in.
2. As A, Pitstop › Riders: A ("You") and B, with how many quests each completed this month; with the same number they share a place.
3. As B, Settings › Privacy › My quests and badges: Only me. On A's phone, reopen Riders: B is gone, and Quests counts B's completion no more.
4. As B, set it back to My friends.

### 57. Bike evacuation in a breakdown (M12 task 2, part 3, RK-237, RK-005)
**Closed, 30 Dec 2026, by automatic tests:** `breakdownHelp.spec` (all tests).

Version 0.9.5 · a phone with the installed app; for step 3 an admin account

1. Hold SOS, then Breakdown (location allowed): under Request help, "Get the bike home" shows the nearest bike service from OpenStreetMap, with its distance, Directions and the "© OpenStreetMap contributors" link. Call 112 stays at the top.
2. Accident and Out of fuel: the card goes.
3. As the admin, publish a test Tow partner with a phone and a place: a breakdown now shows "Call +371 …" for it first. Unpublish it afterwards.
4. With the phone in flight mode, a breakdown shows no card, and the rest of the sheet works as before.

### 58. The route library's database and admin (M12 task 3, RK-051, RK-130)
**Closed, 30 Dec 2026, by automatic tests:** `adminRoutes.spec` "an admin adds a route, gives it a line and a cover, publishes, archives and puts it back" and "the quest editor makes a route from a quest, once; a quest runs on one route only", `routes.test.sql`, `start_town.test.sql`.

Version 0.9.6 · an admin account with its code, and a GPX file of a route in Latvia

1. Admin › Routes: "No routes yet." Add route: titles in English and Latvian, Coast and Twisties, Paved, Learner-friendly. Save route: it opens as a draft.
2. Add from a GPX file: the line on the map, its km, and "Starts in …" or "Starts near …" with the town where it starts.
3. Add cover, then Publish route (two taps): it says "Route published." Archive route, then Publish again: it comes back.
4. Admin › Quests › a quest with a route: under Route library, Make a route from this quest. A draft route opens with the quest's title, line and learner flag, and the quest picked. Back on the quest, Route library links to it.
5. Riders don't see routes yet (the app comes with M12 task 4). Archive the test route from step 3 and delete the draft from step 4 afterwards.
### 59. The route library in the app (M12 task 4, part 1, RK-044, RK-045, RK-051, RK-130)
**Closed, 30 Dec 2026, by automatic tests:** `routes.spec`, `route_library_app.test.sql`. The GPX file on a phone is session 9.

Version 0.9.7 · a phone with the installed app; at least one published route from entry 58

1. Signed out, Ride › Route library: the published routes with their outline, km, surface and where they start; the filters show only the routes of that kind. No Save button.
2. Open a route: its map with "© OpenStreetMap contributors", Ride it opens the phone's maps app with directions to the start, Download GPX gives a file that a GPS app opens. Copy link, then open the link in another browser: the route's page opens.
3. Signed in, tap + on a card: "Saved…". Home shows Saved routes with 1; it lists the route. Take it off there: it stays until you go back, and Home then shows no count.
4. On a route with a published quest: Challenge friends and Open the quest. Post as a ride-out opens the ride-out form with the route's name as the destination.
5. Pitstop › Top › Routes: the route with "1 save" after step 3 (save it again first); All routes opens the library.
### 60. Ride › Random (M12 task 4, part 2, RK-134)
**Closed, 30 Dec 2026, by automatic tests:** `routes.spec` "Ride › Random opens a route of the length picked that the rider has not saved".

Version 0.9.8 · a phone with the installed app; published routes of different lengths

1. Ride tab, Random route: 40–80 km is picked. Pick a route: a route of that length opens.
2. Save it, go back and pick again: another route of that length opens, or "No route of that length that you haven't saved yet." when there is none left.
3. Choose another length: the message goes; Pick a route opens a route of that length.
### 61. Quests from spots on the map (M12 task 7, D85)
**Waiting, session 8:** step 4: is 50 m enough? The rest is proven by `admin.spec` "a quest from spots…" and `quest_spots.test.sql`.

Version 0.9.9 · an admin account with its code; a rider's phone near one of the marks for step 4

1. Admin › Quests › Add quest: "In order" is already on. Save it: the map opens. Tap four places one after another, drag one, tap one and remove it, Undo. Save marks.
2. The quest lists them as marks that need their name and photo rule. Open each: the radius is 50 m. Fill them in.
3. Publish without adding a route: it works. An older quest still has its own radius and order.
4. On the rider's phone the quest's map shows the numbers without a line, and Directions on the card of stop 1 opens the maps app there. After checking in at 1, the card is stop 2. **Note whether 50 m is enough where you stand**: a phone's GPS may be up to 50 m off.

### 62. The quest card with all photos (M12 task 8, D85)
**Closed, 30 Dec 2026, by automatic tests:** `questCard.spec` "all of up to nine photos are on the card, with the date and time it was completed" and "with more than nine photos the rider picks the nine".

Version 0.9.10 · a rider's phone with a completed quest

1. Open the completed quest › Make a quest card: every check-in photo is on it, and under the name the date and time it was completed. Try Story and Post.
2. With a quest of 10 or more checkpoints: "Pick up to 9 photos" shows above the card. Take one off and pick another; the card changes with it.

### 63. Drawing a route on the map (M12 task 9, D89)
**Closed, 30 Dec 2026, by automatic tests:** `adminRoutes.spec` "a route is drawn on the map by marking points, and drawn again later (D89)", `route_line_ride_outs.test.sql`.

Version 0.9.11 · an admin account with its code; a rider's phone

1. Admin › Routes › a draft › Draw on the map: tap along a road you know, drag a point, remove one, Undo, Save the line. The route shows its line, km and start town.
2. Publish it. On the rider's phone open it, Post as a ride-out, and pick a meeting point.
3. As the admin, draw the route again with another start and save. The ride-out's meeting point is where it was.

### 64. Pitstop's categories (M12 task 10, D86)
**Closed, 30 Dec 2026, by automatic tests:** `admin.spec` "Pitstop categories: added, moved, hidden, given a cover, and deleted only without partners (D86)", `pitstop.spec` "the admin's categories…", `partner_categories.test.sql`.

Version 0.9.12 · an admin account with its code; a rider's phone

1. Admin › Pitstop categories: the eight, in Pitstop's order. Move one up; on the rider's phone Pitstop lists them in the new order.
2. Add category: names in English and Latvian, an icon, Save category, then a cover. It isn't in Pitstop yet. Publish a test partner in it: now it is, with the cover at the top of its page.
3. Delete that category: refused, as it has a partner. Hide it: gone from Pitstop.
4. Hide Bike evacuation with a published tow partner: it goes from Pitstop, but SOS › Breakdown still shows the number. Show it again.
5. Delete the test partner, then the test category.

### 65. Partner cover, photos and Sponsored (M12 task 11, D87, D88)
**Closed, 30 Dec 2026, by automatic tests:** `admin.spec` "a partner's cover and photos, six at most, and Sponsored (D87, D88)", `pitstop.spec` "a sponsored partner says so in the list and on its page…", `partner_photos.test.sql`.

Version 0.9.13 · an admin account with its code; a rider's phone

1. Admin › Partners › a published partner: Add cover, then photos one by one; after six, Add photo is gone. Remove one.
2. Turn Sponsored on and save. On the rider's phone the partner has "Sponsored" in its list and on its page, at the same place in the list as before; its page shows the cover and the photos.
3. Turn it off: the label is gone.

### 66. The Map tab (M12 task 5, RK-076)
**Waiting, session 10:** steps 2 and 5. The rest is proven by `map.spec`.

Version 0.9.14 · a phone with the installed app, signed out is fine

1. Open Map: Garages, Fuel and Checkpoints are on, with "© OpenStreetMap contributors" above the tab bar. Show where I am: a cyan dot where you stand.
2. Turn on Food and zoom out over Latvia: does it still move smoothly? Zoom in on a town.
3. Tap a dot: a card says what is there. Open a fuel station, then Back: the map is where you left it.
4. Turn some layers off, close the app and open it again: the same layers are on.
5. In sunlight, can you tell the layers' dots apart?

### 67. Road reports (M12 task 6, RK-196, RK-197, RK-071)
**Waiting, session 8:** step 1, on the way. The rest is proven by `roadReports.spec` and `road_reports.test.sql`.

Version 0.9.15 · two phones signed in as different riders (A and B), outdoors; a moderator's account for step 6. **Don't call 112**

1. On A, Map › + Observation › Gravel: "Reported". A gold pin with its age is where A stands.
2. On B, the pin is on the map within a minute. Tap it: "Last seen …", with nothing about who. Still there.
3. On B, report Gravel at the same spot: "It was reported already", and there is still one pin.
4. On A, tap the pin › Gone: it goes, and on B within a minute.
5. + Accident: "Someone hurt? Call 112 first." stands above the report button. Close it: nothing was reported.
6. As a moderator with the code typed, Take off the map (staff) removes B's report.

### 68. The map credit folds into (i) (small fixes, F9)
**Closed, 30 Dec 2026, by automatic tests:** `mapPicker.spec` "the credit folds into (i) by itself after 5 seconds", `mapCreditControl.test`, `pitstop.spec` for the credit at the end of a list.

Version 0.9.16 · a phone with the installed app, signed out is fine

1. Open Map and don't touch it: the credit is in the bottom left corner, readable, and after about 5 seconds only a small (i) is left. Tap (i): it is back; move the map: it folds.
2. Open a route in the Route library and scroll to its map: the credit is still in full when the map comes into view, then folds.
3. Pitstop: no credit under Services. Places to eat has one small line at the end of its list, and a place's page has it at the bottom.
4. Settings › About › Maps and data: each row opens its source's page.

### 69. One next stop, and the front camera (D90, D91)
**Waiting, session 8:** steps 3 to 5. Steps 1 and 2 are proven by `checkins.spec`.

Version 0.9.17 · two test quests with three spots near you, one In order and one not; **both phones**, as cameras differ

1. Open the one in order: the first stop's card, "Stop 1 of 3", and every mark on the map. Take photo at the spot: the quest comes back by itself at stop 2, and mark 1 has a tick. Open Done: your photo is there.
2. Open the other after its first check-in, with location allowed: the nearest stop left is next. Tap another mark: its card is shown instead.
3. At a check-in, the picture, Take photo and the camera switch are all on screen without scrolling, on both phones. Switch to the front camera: the preview is like a mirror. Take a photo with a sign or a number plate of your own behind you: in Done, the text is readable.
4. At the next stop the front camera opens first. Switch back: the back camera starts, on the iPhone too.
5. In sunlight, can you tell done, next and later marks apart?

### 70. Cards keep their text off the edges
**Closed, 30 Dec 2026, by automatic tests:** `cardFit.spec` and the card check in every "fits a phone" test.

Version 0.9.18 · your usual phone

1. Quest, Pitstop › Instructors, a partner's page and a place's page: no text touches a card's edge.
2. Pitstop › Top and the partner names: nothing underlined.
3. Scroll three or four long screens to the end: the last line is above the tab bar.

### 71. No "Short name" for admins
**Closed, 30 Dec 2026, by automatic tests:** `admin.spec`, the tests that add a theme, a badge and a challenge.

Version 0.9.19 · an admin account

1. Admin › Quests › Add theme: only the names, the icon and the status are asked for. Save one with a capital first letter.
2. The same for Badges › Add a badge and Challenges › Add a challenge. Delete the drafts afterwards.

### 72. Quest, Pitstop and place pages, new look
**Waiting, session 10:** step 4. The rest is proven by `quests.spec`, `pitstop.spec` and `hours.test`.

Version 0.9.20 · your usual phone, best with a quest under way

1. Quest: the quest under way shows how many stops are done; the large card is a newer quest you haven't started. Both open the right quest.
2. Pitstop: switch Top between Quests, Routes and Riders, then See all. Services show a cover or the artwork, and a count.
3. A place to eat with opening hours: is "Open now" right? Directions opens your maps app at the place; Call and Website work.
4. The same place outside in sunlight: can you read the name and the chips?

### 73. Quest and route pages, new look
**Closed, 30 Dec 2026, by automatic tests:** `quests.spec`, `routes.spec`.

Version 0.9.21 · your usual phone

1. Quest › Thematic, then a quest: the name is at the top of the page, on its cover or under the drawing.
2. Ride › Route library: Save on a card's picture works without opening the route.
3. A route: Ride it opens your maps app at the start; Save is beside it; Download GPX is at the end.

### 74. Challenges, Progress and Awards, and groups, new look
**Closed, 30 Dec 2026, by automatic tests:** `challenges.spec`, `badges.spec`, `points.spec`, `groups.spec`.

Version 0.9.22 · your usual phone, best with a challenge going on

1. Quest › Challenges: each rider's bar matches the stops next to the name.
2. Home › Progress: the balance is in the level card. Tap a badge: its sheet still opens.
3. Home › Groups, then a group: how riders join and your own role stand under the name; members, rides and Leave group work as before.

### 75. Friends, inbox, chat, Garage and forms, tidied
**Closed, 30 Dec 2026, by automatic tests:** `chat.spec` "chat fits a phone", `rideOuts.spec`, `garage.spec` "Garage screens … words fit, 44 px targets".

Version 0.9.23 · your usual phone

1. A chat: Mute at the top is whole, beside SOS, also in Latvian and Russian.
2. Ride › Plan a ride: every part of the form starts at the same left edge.
3. Garage › a bike: the odometer and the engine size are two separate parts; save one of them.

### 76. SOS settings and admin, tidied
**Closed, 30 Dec 2026, by automatic tests:** `sosDispatch.spec` "SOS to friends fits a phone", `admin.spec` "the admin area fits a phone".

Version 0.9.24 · your usual phone; an admin account for step 2. Don't send an SOS for this.

1. Settings › SOS and emergency › Who gets my SOS, and Riders who may alert me: the cards are as wide as the screen's other cards. Nothing about who gets it has changed.
2. Settings › Admin: Partners, Quests and the others are rows in one card and open as before.

### 77. Help and support
**Waiting, session 5:** is the help right? `support.spec` proves that it opens.

Version 0.9.25 · your usual phone

1. Settings › Help and support: read the eleven answers in Latvian. Is anything wrong, or does a question you often hear miss?
2. "Something wrong on the map?" opens OpenStreetMap's page. Don't tap Call 112.

### 78. Checking in with a real phone's GPS
**Waiting, session 8:** steps 1 to 3.

Version 0.9.26 · the phone the check-in failed on, at a real stop; stand still for each step

1. On the way: under 1 km, the next stop's card says metres ("340 m from you") and they change as you move.
2. Open the camera a little outside the stop: the line above it says how far, or that GPS is still settling. Take the photo there, then walk to the stop within a minute: it checks in by itself, with the same photo.
3. At the stop the line turns green, "You're here". The photo you took fills its frame, without bars.
4. Settings › Admin says nothing about a quest stuck in review.

### 79. "Nickname" instead of "@handle"
**Closed, 30 Dec 2026, by automatic tests:** `askOnce.spec` "typed capitals become small letters at once, where the cursor is", `profile.spec` "the nickname…", `kin.spec` "Find: a full nickname finds a rider…".

Version 0.9.27 · your usual phone, in Latvian

1. Settings › Account and profile › Edit profile: the field is called "Segvārds", with a hint and an example under it, and the 30-day rule on its own line. If you may change it now, type capitals: they turn into small letters. Go back without saving.
2. Friends › Find: "Vārds vai segvārds". Typing a friend's full nickname finds them as before.

### 80. Contact support and Report a problem
**Waiting, session 5:** step 2, at the end. Step 1 is proven by `support.spec`.

Version 0.9.29 · your usual phone, and an iPhone if you can

1. Settings › Help and support › Rakstīt atbalstam: your mail app opens an empty email to approadkin@gmail.com. Close it without sending.
2. Ziņot par problēmu: the email has two questions and, at the bottom, the app version and "Telefons: Android, instalētā lietotne". Nothing about you or where you are. Send it: it arrives in the Gmail.

### 81. Record, for admins only
**Waiting, later:** Record is for admins only, so no new rider meets it. `record.spec` proves steps 1, 5 and 6; a real drive has to show the others before Record opens.

Version 0.9.30 · the admin account, on your Android phone; for step 2 on, a passenger handles the phone, or you do it only while parked

1. Ride › Start ride: the sheet offers "Ierakstīt šo braucienu" and "Tikai braukt". Read the texts in Latvian. Start recording: the distance and time are large, there is no speed, and Stop is at the bottom.
2. Drive a few km. Lock the phone for a few minutes on the way, unlock it: it carries on by itself, and "Nav ierakstīts" says from when to when. The km don't jump.
3. Swipe the app away and open it again: it opens on the recording, which goes on.
4. Parked: hold Stop for 2 seconds, then Saglabāt braucienu. "Brauciens saglabāts" shows the km. Compare them with the car's trip meter (less the part that wasn't recorded).
5. Another short ride with mobile data off when you save: it stays on the phone, and goes by itself once data is on.
6. With an account that isn't an admin: Start ride works as before, without the sheet.

### 82. Signing out with a ride that isn't sent
**Closed, 30 Dec 2026, by automatic tests:** `record.spec` "Sign out sends the rides first, and says nothing if that works" and "Sign out with a ride that can't be sent: a warning, stay or delete".

Version 0.9.31 · the admin account, on your Android phone; after entry 81's step 5, before mobile data is back on

1. Settings › Account and profile › Izrakstīties, with mobile data and Wi-Fi off: the warning names the ride. Tap "Palikt kontā": you are still signed in, and the Ride tab still says the ride waits.
2. Data on, Izrakstīties again: no warning, and you are signed out. Sign in again: nothing waits on the phone.

### 83. Your rides, and the recording settings
**Waiting, later:** with entry 81: step 2, the line against the real roads. The rest is proven by `rideHistory.spec` and `rides.test.sql`.

Version 0.9.32 · the admin account, on your Android phone, after entry 81's drive

1. Ride tab, at the end: "Tavi kilometri" shows this month and this year. Tavi braucieni lists the drive.
2. Open it: the map's line follows the roads you drove and breaks where the phone was locked. Nothing shows a speed. Read the texts in Latvian.
3. Settings › Brauciens un ieraksts: change auto-pause, close the app and open it: it is kept.
4. Delete a ride you don't need: two taps, and its km are gone from the Ride tab.

### 84. Ride privacy: what a friend sees
**Waiting, later:** with entry 81, **before Record opens to riders**: step 3 with a real drive. `ride_privacy.test.sql` proves the 500 m, `rideHistory.spec` what a friend sees.

Version 0.9.36 · the admin account A, with entry 81's drive in Tavi braucieni, and a friend's account B on another phone, at the earliest the day after the drive

1. On A: Settings › Privātums: "Mani braucieni" says "Tikai es", and "Slēpt brauciena sākumu un beigas pie mājām" is on. On B: A's page has no row "Braucieni".
2. On A: Mani braucieni › Mani draugi. On B, open A's page again: "Braucieni" lists the drive with its date and km, and the bike only if A's "Mani motocikli" lets friends see it. No time anywhere.
3. On B: open the ride. No part of the line is within 500 m of where the drive started or ended, also where the drive passed there on the way; a drive that stayed that close has no map at all. On A, the same ride shows all of it.
4. On A: back to "Tikai es". On B, the row is gone when A's page is opened again.
5. Read the texts in Latvian.

### 85. Rings, goals and the year calendar
**Closed, 30 Dec 2026, by automatic tests:** `goals.spec`, `ride_goals.test.sql`; the owner approved the Latvian on 29 Dec 2026.

Version 0.9.34 · the admin account, on your Android phone, after entry 81's drive

1. Sākums › Progress un balvas: "Braukšana" on top shows this week's km and ride days, without rings. Tap "Izvēlies savus mērķus", set 200 km and 3 days, save: two rings with the numbers beside them.
2. Mēnesis and Gads: the same rings against a month's and a year's part of the goal. The left arrow shows an earlier week: only what was ridden, nothing about a goal.
3. Mainīt mērķus: turn on "Attāluma mērķis dienai": Diena appears. Turn on "Apturēt manus mērķus" with a last day: the rings are empty and say until when. Turn it off again.
4. Gada kalendārs: the drive's day is coloured. Tap its month: the day, its km and the ride; the ride opens.
5. Nothing shows a speed or a riding time. Read the texts in Latvian.

### 86. The odometer when a ride starts
**Closed, 30 Dec 2026, by automatic tests:** `record.spec` "the odometer is asked for the bike that needs a reading, and never holds the ride up".

Version 0.9.35 · the admin account, a bike with a service item by km and no odometer reading in the last 30 days (or none at all)

1. Brauciens › Sākt braucienu, with "Ierakstīt šo braucienu" chosen: under the bikes, "Ko rāda odometrs?". Type the reading and save it: the card goes, and Garāža shows the reading and the km left from it.
2. Without typing anything, "Sākt ierakstu" works too.

### 87. The recording test report on a hidden page
**Closed, 30 Dec 2026, by automatic tests:** `report.test` "judges nothing when the page was on screen under 80 % of the time, and says how much", `recordingTest.spec`.

Version 0.9.37 · any phone, parked

1. Settings › About, five taps on the version, Start recording. Lock the phone at once for 2 minutes, unlock it and tap Stop.
2. The report says how much of the time RoadKin was on screen, and checks 1 and 2 say "Not enough time on screen to judge" with that percentage, never PASS.

### 88. With the phone reading aloud
**Waiting, session 10:** step 2. Step 1 is proven by the names the tests look for.

Version 0.9.38 · Android with TalkBack, or iPhone with VoiceOver (Settings › Accessibility), in Latvian

1. Garāža with two bikes: the button under the second one is read as "Padarīt par galveno" and the bike's name.
2. Go through Sākums, Brauciens and Karte by swiping: every button is read with a name that makes sense, and SOS can be found on each. Write down what is unclear.

### 89. A screen that doesn't open
**Closed, 30 Dec 2026, by automatic tests:** `broken.spec`; the owner approved the Latvian on 29 Dec 2026, the Russian is in RU_REVIEW.md.

Version 0.9.39 · nothing to do by hand: it shows only when something breaks

1. Read the Latvian and Russian texts: "Šis ekrāns neatvērās", "Te radās kļūda. Pārējais RoadKin darbojas.", "RoadKin pārstāja darboties", "Pārlādē lietotni. Ja kāds var būt cietis, zvani 112 tūlīt."
2. If you ever see one of these screens, note what you tapped just before.

### 90. Pitstop's new drawings
**Waiting, session 6:** step 3. The rest is proven by `pitstop.spec` "the drawings at … px" and `admin.spec`.

Version 0.9.40 · your Android phone

1. Pitstops: every tile's drawing reaches the tile's edges and is sharp, with the name, the count and an arrow below it. No darker box around any drawing.
2. Open a category, a place and a partner without a cover: the same drawing across the top, behind Back and SOS, and the name clear below it.
3. Turn on flight mode, close the app and open it again: the drawings are still there.
4. Admin › Pitstop categories: upload a cover for one category; its tile and page show the cover. Remove it: the drawing is back.

### 91. Android app: does it record with the phone locked?
**Closed, 30 Dec 2026, by automatic tests:** replaced by entry 95: the same question with a newer app.

Version 0.9.41-test · an Android phone, the file `roadkin-test.apk`, one drive or ride of at least 15 minutes. **The most important test now: the rest of the app waits for it**

**First walk, 29 Dec 2026 (0.9.41, Samsung, Android 17): not judged, battery saver was on.** 0 readings with the screen off in 44 minutes, about one a second with it on; the recorder kept running. To repeat with battery saver off and everything else the same: don't plug the phone in, don't change the app's battery settings, and see that battery saver is still off at the end (0.9.41's report notes it only at the start; 0.9.45's at every change). Either version will do.

**With 0.9.45, also 2 minutes at home:** battery saver on, start a recording, screen off for a minute, stop, copy the report. It shows this phone's rule for location, which can be read only while battery saver is on. It doesn't replace the repeat.

1. Install the file. Android asks to allow installs from the app you opened it with: allow it for this once. The app is called "RoadKin test" and sits beside the web app.
2. Parked, open it and tap Start recording. Location: **"While using the app"**, with "Precise". Notifications: allow. A "Recording your ride" notification appears.
3. Wait until Readings counts up, lock the phone and put it in a pocket. Ride for at least 10 minutes. Leave it locked; answering a call is fine.
4. Parked again: unlock, open RoadKin test, tap Stop recording. Type the km from the odometer or another app under "Reference app, km".
5. Tap Copy report and send it. It has times and distances, no positions.
6. Pass: "Check 1 … PASS". If not, note the phone's model and whether battery saver was on.

### 92. Calm loading
**Waiting, session 6:** step 3. The rest is proven by `calmLoading.spec`.

Version 0.9.42 · your Android phone, on mobile data

1. Open Quest for the first time after the update: dark boxes, then the covers fade in. No drawing shows before a cover, and nothing jumps.
2. Go to Pitstops, Brauciens and back to Quest, a few times: everything is there at once.
3. Turn on flight mode, close the app and open it again: Quest and Pitstops show the same quests, places and covers as before.
4. Admin: upload a new cover for one quest. On the Quest tab it replaces the old one within a second or two.
5. Sign out and in again with quests under way: they come back, after a moment of dark boxes.

### 93. Large text
**Waiting, session 10:** all steps.

Version 0.9.43 · your Android phone (Chrome: Settings › Accessibility, text size about 130 %), in Latvian

1. Set the larger text, close RoadKin and open it again. If nothing gets larger, say so: then the phone enlarges in another way than the tests assume.
2. Look at Home, Quest, Map, Pitstops and a place in Pitstops: no word is cut off or broken in the middle, and no button covers another.
3. On the Map, the credit at the bottom can be read in full above the tab bar, with the two report buttons above it.
4. Hold SOS: the sheet's buttons can all be read and reached. Close it without sending.
5. Set the text back to normal.

### 94. Sign in over its clip
**Waiting, session 5:** both steps, on the way.

Version 0.9.46 · either phone, outdoors in daylight if you can

1. Sign out, or open RoadKin in a private window, and watch Sign in for one round of the clip (6 seconds): every text can be read the whole time, also "or" and "New rider?".
2. The clip still looks like a ride and not just a dark screen. If it is too dark for your taste, say so.

### 95. The drive that decides N3
Version 0.9.47 (test app) · **Passed, 30 Dec 2026** (project owner): 50 minutes, 17 of them locked, one reading a second throughout, no gaps, 28.31 km. N3 is decided.

**Still open, and holding nothing up:** the distance against a reference (step 4), and a stop of 10 minutes or more with the phone locked (step 3). Both can be done with Record itself, entry 102.

1. Turn battery saver on and tap Start recording: RoadKin says that this ride won't be recorded with the screen off. "Turn it off" opens the phone's settings. Turn it off there and go back: the warning is gone.
2. Tap Start recording, lock the phone and put it away, not charging. Leave the app's battery settings as they are.
3. Drive for 30 minutes or longer, with one stop of 10 minutes or more on the way. Note when you stopped and drove on.
4. Parked again: unlock, stop, enter the odometer's km, copy the report and send it with the times of the stop.
5. If you like, at home: start a recording and turn battery saver on. The notification says that the ride isn't recorded with the screen off, without a sound, and changes back when you turn it off.

### 96. The Android app as a real app
**Waiting, session 9.**

Version 0.9.56 (test app) · your Android phone

Keep RoadKin from the browser installed too: the app has no notifications yet, so an SOS from a friend reaches you only there.

1. Open RoadKin test: it opens like the web app, not on the recording test. The test page is under Settings › About, five taps on the version.
2. Sign in with email and password. Close the app fully and open it again: you're still signed in.
3. Sign out and choose Continue with Google: your browser opens, and after your account is chosen you're back in the app, signed in.
4. Open a quest, then a stop, and press the phone's Back twice: one screen back each time. Open a sheet: Back closes only the sheet. On Home, Back leaves the app, and opening it again shows it as it was.
5. Share an invite link: the phone's own share sheet opens, and the link starts with johnnybravo72.github.io, not localhost.
6. Open a route and download its GPX file: the phone asks where to save it. Then share and save a quest card, if you have a completed quest.
7. Scan a friend's QR, and open the camera on a check-in: the phone asks once, then shows the picture.
8. SOS: open the sheet and close it without sending. "Call 112" opens the phone's dialler with 112 in it: don't call.
9. In the phone's settings, Apps › RoadKin test › Open by default: allow the web address. Now a RoadKin link from a message opens in the app.

### 97. Who may change what
**Waiting, session 4:** both steps, on the way. The rest is proven by `who_may_change.test.sql`, `checkin_review.test.sql`, `checkins.spec` and `deleteAccount.spec`.

Version 0.9.51 · the two phones of session 4

1. While B is suspended for the day: on B, change the bike's model and add a photo to it. Both are refused with the reason. Delete a photo: that works.
2. On the admin account: Settings › Delete account says that RoadKin has no other active admin, and there is nothing to confirm.

### 98. Only for testers
**Waiting, session 8:** step 1, before you ride the test quest. The rest is proven by `testers_only.test.sql` and `admin.spec`.

Version 0.9.52 · your own phone and one signed out (or a private window)

1. Signed out: Quest, Pitstop and Pitstop's Top show none of the test quests, badges or the test instructor, and a test quest's address says it can't be opened. On your own account they are all still there.

### 99. A new rider's first minutes
**Waiting, session 5:** steps 1 to 3, with the new account of that session. The rest is proven by `newRiders.spec`, `askOnce.spec` and `startScreen.test`.

Version 0.9.53 · a phone in Latvian that never had RoadKin (or a private window), on mobile data

1. Open the address: within 2 to 3 seconds you can read the first screen, in Latvian. The photo comes a little later, and nothing jumps.
2. Make an account: "Izveidot kontu" is in sight at once, and your name is the first thing it asks.
3. Home greets you by name and shows two next steps. The first opens the nearest quest, and its page says where it begins. The × puts a step away for good.
4. On an account that has no name yet: RoadKin asks for it once the next time it opens.

### 100. Test content hidden, and 16 or older asked in place
**Waiting, session 8:** step 1, before you ride the test quest. The question itself is proven by `age16.spec` and `ageQuestion.test`, the switches by `admin.spec` and `testers_only.test.sql`.

Version 0.9.54 · signed out, or a private window

1. Quest shows only Cape Kolka, without a theme's name; Pitstop no longer lists AB Schools. On your own account everything is still there.

### 101. The three emails in Latvian: sign-up, sign-in, password reset
Version 0.9.54 · **Passed, 30 Dec 2026** (project owner, on the live project): the sign-up and sign-in emails arrive with the right subject and text, the sign-in one with "pierakstīties", and both codes work. The password reset email arrives, its code works, and the new password signs in.

**Waiting, session 5:** whether they land in spam. The test used a temporary inbox; the project owner repeats it with real Gmail, Outlook and inbox.lv addresses.

### 102. Record in the Android app
**Waiting, session 9 and your next drive.** The rest is proven by `recordInApp.spec`, `phoneRide.test` and, on an emulator, `e2e-android/record.ts` (locked, the page closed by Android, the app killed) and `rest.ts` (long stops).

**Long stop, 1 Jan 2027 (0.9.60, Samsung): failed in two points, fixed in 0.9.61.** One ride, 10.2 km, and it carried on by itself. But a walk during the stop carried on with the ride, added km and showed as not recorded; and driving off after a second stop, where the phone hardly moved, was noticed only at the two-minute GPS check, so the start of that road is missing on the map. No battery problem noticed; the battery and the odometer weren't noted, so both come from the next ride. **Next: steps 7 to 9, with 0.9.62**, where a ride rests after 15 minutes for everyone (D97).

Version 0.9.62 (test app) · your Android phone, on an account that is an admin or on the tester list

1. Ride › Start ride › Record this ride: nothing about a holder, a charger or a lit screen. Tap Start recording and lock the phone.
2. Drive with one stop of 10 minutes or more, the phone locked all the time. Note the odometer before and after.
3. Unlock and open RoadKin: the km are there and nothing says "Not recorded", unless there was no GPS signal. Stop, save, and compare the km with the odometer.
4. Open the ride in Your rides: the map shows the whole way. Progress counts the km.
5. On another short ride: close RoadKin from the list of open apps while it records. Open it again a few minutes later: nothing is missing.
6. In a browser, on an account that is only a tester: Start ride offers no recording.
7. **A lunch stop** of 40 minutes or more. Settings › Ride and recording no longer asks how long. After about 15 minutes the notification says Resting, without a sound. Note the battery and the time when it starts resting and when you leave: resting now uses the accelerometer and a GPS check every minute, and what that costs isn't measured yet. Walk more than 300 m with the phone during the stop, and back: the notification still says Resting. Ride on without touching the phone: within half a minute of riding the notification says Recording your ride again. In the ride, the walk added no km, and nothing says "Not recorded" for the stop, the walk or driving off.
8. At Stop, the long stop is shown with End the ride here. Leave it, unless the ride really ended there. A stop of 15 to 30 minutes, for coffee, rests too but isn't shown there.
9. Only if it happens by itself, never looked for: after a traffic jam, a ferry or a closed level crossing of more than 15 minutes, the km still agree with the odometer (a ferry's own crossing may be added).

### 103. Notifications in the Android app
**Step 1 passed on 31 Dec 2026 (0.9.58)**: a friend's message arrived with the app closed and the phone locked, the tap opened the chat, and the server recorded that Google accepted it. **Step 2, the SOS, passed the same day**: sent and arrived at 14:18 with the app closed and the phone locked, three long vibrations, the tap opened the request with the position, the answer reached the friend, and "I'm OK" ended it. **Next: steps 3 to 5.** Proven on an emulator before: a message sealed as the server does opens on an emulator, shows as an SOS and opens its screen (`e2e-android/push.ts`), and the rules about who gets what (`app_push.test.sql`, `notify`'s tests).

Version 0.9.60 (test app) · your Android phone and a second phone with a friend's account

1. Settings › Notifications: turn them on. The phone asks once. Keep the web app's off on the same phone, or everything comes twice.
2. Lock the phone with RoadKin closed. The friend sends an SOS (Breakdown): the app's notification comes within seconds, with its own vibration. A tap opens the request.
3. Start a recording and lock the phone. A chat message from the friend stays quiet; an SOS comes through. After you stop, one summary.
4. Leave the phone lying still and locked for an hour, then get another SOS: it still comes at once.
5. Turn notifications off, or sign out: nothing comes to the app any more.

### 104. Notifications that stopped: back by themselves, or a warning on Home
Proven by `pushCheck.spec` (web and Android app, with a stand-in for the phone), `push.test.sql`, `app_push.test.sql` and, on an emulator, `e2e-android/push.ts`.

Version 0.9.60 · your Android phone, the test app (the web app's stay off on this phone; its side is proven by `pushCheck.spec`)

1. Settings › Notifications: turn them on. Sign out, and sign in again with the same account: they are on without asking, and no warning shows on Home.
2. In the phone's own settings, block notifications for it, then open it: Home says they don't work on this phone. How to allow them leads to Settings › Notifications.
3. Allow them again in the phone's settings and come back: the warning goes by itself (if it doesn't, tap Turn on again).
4. Turn them off in Settings › Notifications: no warning, also after a restart.
