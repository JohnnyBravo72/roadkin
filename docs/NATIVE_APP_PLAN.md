# RoadKin as an Android and iPhone app: the plan

Written 29 Dec 2026 at the project owner's request. **Decided the same day: N1 to N3 (Android), only what the locked-phone test needs first, as an APK file; no accounts and no iPhone work until N3 passes.** **N3 passed on 30 Dec 2026.** Next: N6 on Google's free plan. The iPhone (N4, N5) isn't decided: the project owner decides in January, because of the yearly fee and whose name the account is in. The rest is a plan. Prices and store rules were read on that day from the pages listed at the end; check them again before paying.

## Recommendation
**Yes, wrap RoadKin with Capacitor, Android first, for testers only, and keep the April beta on the web app.** The beta doesn't wait for it. Task N1–N3 (Android) answer the main question, whether a ride records with the phone locked in a pocket, before the larger iPhone part starts.

Why: in the four recordings so far RoadKin was on screen 3 %, 56 %, 10 % and under 1 % of the time, and a web page gets no GPS while it is hidden. Better code in the web app can't change that. Only an installed app may keep reading GPS with the screen off.

## Web recording or a real app

| | Web app, phone in a holder | Real app |
|---|---|---|
| Phone locked or in a pocket | Records nothing | Records |
| Navigation, a call or music in front | Records nothing | Records |
| Screen | On for the whole ride: heat, sun, USB power needed | Off |
| Battery | Highest: screen and GPS | Lower: GPS without the screen. How much is measured in N3 and N5 |
| How a rider gets it | A link | An invitation, then Google Play or TestFlight |
| Updates | At once | App builds, minutes on Android's internal track; the iPhone's first build is reviewed |
| Cost | None | About $124 the first year, then $99 a year |
| Notifications, SOS included | Work, but on an iPhone only once RoadKin is on the home screen | The phone's own notifications |
| Good for | A few riders with a powered holder | Everyone else |

The web app stays either way: same code, and it remains the way in for new riders. Web recording can stay as a second choice for a phone in a powered holder.

## How it works
- Capacitor puts the same React build inside an Android and an iPhone app. Screens, database and rules stay as they are.
- A background location plugin reads GPS while the phone is locked. First choice: `@capacitor-community/background-geolocation` (MIT licence, free, updated 20 Dec 2026, Capacitor 9). Its known limit: in the background it hands each point to the web page, which the phone may slow down. **So points must be written to the phone's storage by native code**, and N3 tests that. If the plugin isn't reliable enough, the choice is our own small native part or Transistorsoft's paid plugin, which needs a licence for release builds (price not confirmed; ask before buying).
- The rules stay: only a ride the rider started, rests after 15 minutes without moving and ends by itself after 3 hours, gaps shown as gaps, no speed anywhere.

### As built for the locked-phone test (0.9.41, 29 Dec 2026)
Only what the test needs; the rest of N1 and N2 waits until it passes.
- **Our own small recorder, not the plugin**: `RecorderService.java`, a foreground service with Android's own GPS, about 200 lines, no Google Play services. It writes each reading straight into a file on the phone, so nothing depends on the web page in the background. It ends by itself after an hour without moving. The file is kept out of backups, and Clear deletes it.
- **Permission "While using the app"**, never "all the time": a recording always starts from the rider's tap.
- The app ("RoadKin test", id `lv.roadkin.app.test`) opens on the recording test page, whose report here judges the locked phone: every gap over a minute counts, and under 10 minutes locked it doesn't judge. The web page's own test is unchanged.
- **`.github/workflows/android.yml`** builds the APK and records on an emulator that is locked and in Android's deepest sleep for 3 minutes. That shows the app does its part; only a real phone shows what its maker's battery saving does. The APK is an artifact of the run. Its signing key is only for test builds (repository secrets).
- Known limit: links back from emails and Google sign-in aren't set up in the app (N2). The test needs no account.

### First walk with the phone locked (29 Dec 2026): not judged yet
Samsung, Android 17, 51 minutes. **Battery saver was on.** 0 readings in the 44 minutes with the screen off, about one a second in the 7 minutes it was on, also with another app in front. Android never closed the recorder. The project owner repeats it with battery saver off and everything else the same. **Until then N3 is neither passed nor failed, and nothing more of N1 to N3 is built.**

**Does battery saver turn GPS off with the screen?** It can, and the phone's maker decides:
- Android's documentation: "Location services may be disabled when the screen is off", and the manufacturer "determines the precise restrictions". An app can read the phone's rule (`PowerManager.getLocationPowerSaveMode()`): one of five, from no change to GPS or all location off with the screen.
- Android's own default is the mild rule: location only for apps in the foreground, and a recorder like ours (a foreground service) counts as one. The walk doesn't fit that rule, so this Samsung probably uses a stricter one. Not proven until the repeat.
- Samsung says only that power saving "may restrict location services and background activity". Nothing found from Samsung about GPS with the screen off, or about an exception for apps.

**Can an app like ours avoid it?** Not under the strict rules. In Android's source they stop every ordinary request while the screen is off; a foreground service, a wake lock and "Unrestricted" battery use aren't looked at. The only way past is a permission kept for the system and emergency apps. So the proper way is to ask the rider to turn battery saver off. "Unrestricted" lifts other limits, and may matter for those: the repeat shows it.

**Built now, for the test only** (0.9.45, project owner, 29 Dec 2026): the report has battery saver and the phone's rule for location at the start and at every change, and says "No readings with the screen off" when there were none. The emulator test records under Android's own rule and under a strict one.

### Two drives with 0.9.45 (29 Dec 2026): battery saver was the cause
Same phone, unlocked only at the start and the end.
- **Battery saver on**: the phone reports rule 1, GPS stops with the screen off. 0 readings in 6 min 40 s.
- **Battery saver off**: 545 readings in 11 min 8 s, about one a second. One gap of 2 min 4 s, its ends about 20 m apart.

**What the gap was isn't proven.** Not our recorder: it asks for every reading, however short the distance. Not Android's own pause for a phone that lies still either: in its source that needs deep sleep, and leaves out requests of the highest accuracy, which ours is. That leaves weak signal, or something of Samsung's. No reading was inaccurate (over 50 m), which speaks a little against weak signal. The project owner was on foot around a building at the time, not driving, with walls beside or a roof above. So: **probably weak signal, not proven** (project owner, 29 Dec 2026). The next drive decides.

**Built** (0.9.47): the warning below, and an explanation under each gap in the report. The recorder notes every 10 s whether GPS is on, satellites in view and used, the strongest signal, how old Android's own last GPS position is, and deep sleep; no position in it. The report then names the likely cause: weak GPS, a GPS the phone paused, positions Android kept to itself, or a recorder that was asleep.

**N3 wasn't passed yet**, but good enough to go on with N2 (project owner). One more drive of 30 minutes or longer, with a long stop, decides it. The app's battery limits stay as they are; "Unrestricted" is tested only if that drive has gaps while moving. A locked phone is not a gap by itself in the app: only missing readings are.

**The warning** (project owner, 29 Dec 2026; built):
1. **Warn by the phone's rule, not by battery saver alone.** Battery saver on and a rule that stops or holds back GPS with the screen off (1, 2 or 4): warn. A rule that leaves a recorder like ours alone (0 or 3): don't. Also warn where the rule can't be read (Android 8; agreed the same day).
2. **Before a recording starts**: the sentence, a main button to the phone's battery saver settings, and a second one that starts anyway. The rule is read again when the rider comes back.

| | Text | Main button | Second button |
|---|---|---|---|
| EN | Battery saver is on. With the screen off, this ride won't be recorded. | Turn it off | Start anyway |
| LV | Ieslēgts enerģijas taupīšanas režīms. Ar izslēgtu ekrānu šis brauciens netiks ierakstīts. | Izslēgt | Sākt tik un tā |
| RU (to be read by a Russian speaker) | Включён режим энергосбережения. С выключенным экраном эта поездка не запишется. | Выключить | Всё равно начать |

3. **If it comes on during a ride** (also by itself at a low battery): the recording's notification says so, without sound, and changes back when it is off.
4. **The app's own battery limits**: the same two, only if a drive shows they matter.

### The drive that decided it (30 Dec 2026): N3 passed
Decided by the project owner. Samsung, Android 17, app 0.9.47, battery saver off, the app's battery limits left on.

| | |
|---|---|
| Time | 50 minutes, 17 of them with the screen off |
| Readings | One a second throughout: 2957, of them 1025 with the screen off |
| Longest wait with the screen off | 1 s |
| Gaps over a minute | None |
| Distance | 28.31 km |
| Battery | 67 to 62 % |

Still open, and holding nothing up: the distance against a reference, and a stop of 10 minutes or more with the phone locked.

### Record uses it (0.9.56, 30 Dec 2026)
- **Start ride in the app** records with the phone's own recorder, from the live screen to history, map and rings. Admins and the tester list only; the web stays admin-only.
- **A locked phone is not a gap.** Only missing readings are, and the time the recorder itself was off.
- **Each reading goes into the ride's own file on the phone first.** A closed page, a crash or an empty battery loses nothing already recorded. Opened again, the app carries on by itself and shows the time in between as a gap.
- **It rests at a long stop** (0.9.60, D97 as changed on 31 Dec 2026): after 15 minutes without riding, for everyone (since 0.9.62; before, the rider chose 30 or 60), GPS is read every minute, and every second while something moves and for 3 minutes after. The phone feels that from its accelerometer (most of the last ten seconds) and from Android's significant motion sensor; a reading over 50 m away counts too. If it feels nothing, up to a minute of riding on can show as not recorded. After 3 hours it ends where the rider arrived, and a notification without sound says to open RoadKin. **A walk is no ride** (0.9.61, 1 Jan 2027): however long, it doesn't carry on with the ride, adds no km and is no gap, also when it began before the rest did. Only clearly riding carries on: twice in a row 45 m or more in ten seconds, leading somewhere. The ride then counts from where the riding began, also through a car park or a red light. How fast is worked out in the recorder (`Riding.java`) and never written down. **A queue loses no km** (0.9.62): a traffic jam that only creeps forward also makes the ride rest, but once it goes on from further along, the page looks at the way in between (`rest.ts`, `crept()`). A steady walk stays out; stopping and going, or anywhere faster than a walk, was the vehicle, and its km count, without walks from it and back. So does a ferry's crossing, as it always did. A phone shut down while resting goes on resting when RoadKin is opened. If the phone held GPS back (battery saver), a time without readings is a gap, never a rest. The processor stays on while resting; what that costs in battery isn't measured yet.
- **A ride with a long stop and riding after it isn't saved by itself**: the rider first sees Save and "End the ride here"; the same after End ride in the notification.
- `e2e-android/rest.ts` tests it on every push with the waiting 60 times faster, and in real time when the workflow is started by hand with `real_time`. **Passed in real time on 31 Dec 2026 (0.9.60, run 52990374234)**: a 50-minute stop, the app shut down while resting, and a stop of over 3 hours. The emulator has no motion sensor, so the first minute of riding on was not recorded there, as described above; what a real phone does is step 7 of entry 102.
- **Start ride asks for no holder and no lit screen**; that text stays on the web. The battery saver warning comes first where the phone would stop GPS.
- How it works: ARCHITECTURE.md, Record. `e2e-android/record.ts` tests it on the emulator.

### N2: the app as a real app (built 29 Dec 2026, 0.9.49)
- **Opens at its own first screen**, no longer on the recording test (Settings › About, five taps on the version).
- **Sign-in**: with email it works as on the web. Google opens in the phone's own browser, which is the only place Google allows it, and comes back by the app's own address, `lv.roadkin.app://sign-in` (test builds `lv.roadkin.app.test://`). Supabase allows the test builds' address since 29 Dec 2026; the final one has to be added with the final app id. The code in it is useless to any other app (PKCE).
- **Links**: every link the app makes is the web app's, so anyone can open it. RoadKin links open in the app once the rider allows it in the phone's settings. For that to happen by itself, the web address must name the app in a file at its root (`assetlinks.json`), which needs a separate repository: later, with the final app id and key.
- **Back**: closes a sheet or goes one screen back; on the first screen the app stays open behind.
- **Share and save**: Android's own share sheet and "save as". Only the one shared file can be read by the app the rider picks.
- **Camera**: for check-ins and QR, asked for when first needed.
- **Updates**: the app reads `public/android-app.json` from the web address and says when a newer app file is out, never during a ride. **Raise the version in that file only when testers are given a new app file.**
- **Not there yet**: notifications (N6). Settings › Notifications says so, and to keep the web app, which is where an SOS arrives.
- **Edge Functions**: `delete-account` and `reported-photo` accept the app's pages (`https://localhost`) once deployed.
- `e2e-android/app.ts` checks all this on the emulator, except signing in.

### N6: notifications, prepared without an account (30 Dec 2026)
Built, and does nothing until the Firebase project exists. Browsers get theirs as before.
- **On the server nothing changes in who gets what.** The app is one more row in `push_subscriptions` (`save_app_push()`, address `fcm-app:` and Google's token), so SOS, riding mode, the summary, blocks and the rider's own choices work as they do for browsers. An SOS counts the app among the phones it reached.
- **Google carries the message and can't read it.** The phone makes its own keys and the server seals each message for them, as for a browser. Google sees which phone and when.
- **SOS has a channel of its own**: its own vibration, and it still sounds when a rider silences the rest in the phone's settings. It never breaks through Do not disturb: that needs a permission we don't ask for.
- **Nothing is asked of Google until the rider turns notifications on.** Off, signed out or the account deleted: the keys go, and what is still on its way can't be opened.
- A tap opens the screen in the running app, without loading it anew, so a recording goes on.
- Code: `PushPlugin.java`, `PushKeys.java`, `PushMessages.java`; `src/features/push/appPhone.ts`; `supabase/functions/notify/appPush.ts`. `e2e-android/push.ts` seals a message as the server does and opens it on the emulator.
- **Missing**: Google's own part, which only a real phone can show. An app the rider has force-stopped in the phone's settings gets nothing until it is opened again: that is Android's rule.
- **Two things from Firebase** (free Spark plan, no card, no Analytics): `google-services.json` for the app (GitHub secret `FIREBASE_ANDROID`; Google calls it not secret) and a service account key for the function (Supabase secret `FIREBASE_SERVICE_ACCOUNT`, a real secret: never in the repo or a chat, never printed). Both files are saved in `backups/firebase/`, which Git ignores, and go from there straight into the secrets. **Both are in place since 31 Dec 2026.** The first notification reached a real phone the same day, and the key file was then deleted from the computer: there is no backup, because a new key can be made at any time.
- **If the key leaks, or may have**, replace it. It takes a few minutes, and browsers get their notifications all the while:
  1. Firebase console › Project settings › Service accounts › **Generate new private key**. Save the file in `backups/firebase/`, the only key file there.
  2. `npm run firebase-key` puts it into Supabase's secrets without showing it and says whether it arrived. `notify` needs no new deploy.
  3. **Delete the old key**: Google Cloud console › the project RoadKin › IAM & Admin › Service accounts › the `firebase-adminsdk` account › Keys. Until then the leaked one still works. Its creation date tells the two apart. Passes already given out with it can last up to an hour.
  4. Send a test notification to a phone with the app, then delete the file from the computer.
  5. Find out where it leaked. Out of Git, a chat or a log it can't be taken back, so step 3 is what counts.
- **What keeps it from leaking**: the function never logs it, only Google's status numbers; it is in no table, and `npm run dump:live` refuses to save a table that holds a private key; CI fails if one is committed or built into the site (`scripts/secrets.ts`).
- With both the web app and the Android app on one phone a rider gets everything twice: turn it off in one of them, once the Android app has proven an SOS.

## Tasks: 8, plus 2 in reserve

| | Task | Needs from people |
|---|---|---|
| N1 | Android shell: Capacitor, builds and signing in GitHub Actions, the app opens with its own files | Google Play account |
| N2 | What a web page does differently inside an app: Google sign-in in the phone's own browser, links that open the app, camera for check-ins, share, the Back button, updates without the service worker | |
| N3 | **Recording with the phone locked, Android**: permission, the lasting notification, points saved on the phone, automatic stop, the test report. **Go or no-go** | One drive, phone locked in a pocket |
| N4 | iPhone shell: builds on GitHub's Mac machines, signing, TestFlight | Apple Developer account, a test iPhone |
| N5 | **Recording with the phone locked, iPhone** | One drive, phone locked in a pocket |
| N6 | Notifications through Google (Android) and Apple (iPhone): the `notify` function, a table of devices, SOS first | Free Firebase project |
| N7 | Permission texts in three languages, privacy policy, the stores' privacy forms, Google's video of the recording | Legal check, together with the web app's |
| N8 | Fixes from both drives and different phones | Testers with Samsung and Xiaomi phones |

N6 isn't optional: web notifications don't work inside the wrapped app, so without it a rider using only the app would miss an SOS. Until N6 is done, testers keep the web app installed too.

After that, not counted: public store release, live location, crash detection, offline maps.

## The April beta
- The beta (15 April 2027) opens on the web as planned. Code is ahead of the milestone dates, and what can still move the beta is people's work: the legal check, moderators, content and the bike test. Eight tasks fit beside that, but they use much of the slack.
- **If N3 passes by 1 March**, Android testers get the app for the beta and record with it. **If N5 passes by 25 March**, so do iPhone testers. Otherwise they join later, and the beta runs without Record for them.
- The bike test (late March to 10 April) then tests the app with the phone locked, which is also easier than two hours in the sun with the screen on.
- Start only after the owner's go-ahead. The accounts are the slow part, so open them first.

## Costs and accounts

| What | Cost | Notes |
|---|---|---|
| Apple Developer Program | $99 a year | As a person: the seller's name in the App Store is your own name. As an organisation: needs a legal entity, a D-U-N-S number and a website on its own domain |
| Google Play developer account | $25 once | A personal account opened now needs 12 testers for 14 days in a row before a **public** release; the internal test track doesn't |
| Builds | Free | GitHub's standard machines, Macs included, are free for public repositories |
| Firebase Cloud Messaging | Free | **Open since 31 Dec 2026**: project "RoadKin" (`roadkin-8f07d`), Spark plan. Owned by the project owner's own Google account; approadkin@gmail.com is being added as the second owner |
| Test iPhone | Borrowed, or a used one | One is needed regularly, not only for one drive |

**Who runs RoadKin** (a person or an organisation) is still open for the privacy policy; it decides which accounts to open.

## Is a Mac needed?
**No, not to build, sign and send to testers**: GitHub's Mac machines do that. Capacitor's own guide does recommend a Mac for testing. Without one, a fault that shows only on an iPhone is found by build, install and logs, which is slower. If that gets stuck, borrow a Mac for a day; don't buy one now.

## How testers install it
- **Android**: Google Play's internal test, by link, up to 100 testers, without the 12-tester rule. The other way is an APK file. Google starts checking developers' identity worldwide in 2027 for apps installed outside Play as well, so Play is the simpler way.
- **iPhone**: Apple's TestFlight app and a link, up to 10,000 testers. Apple reviews the first build. **Each build stops working after 90 days**, so a new one goes out at least every two months or so.
- Neither shows RoadKin publicly in the stores.

## Battery
GPS every second costs battery, but the screen usually costs more, and it is off. No number until measured: N3 and N5 note the battery before and after one hour. Some Android makers close background apps (Samsung and Xiaomi are the best-known), so the app shows how to exempt RoadKin and marks any gap honestly. On an iPhone, closing the app by swiping it away also ends the recording.

## Location permission
- **"While using the app" should be enough** on both. The recording starts with a tap while RoadKin is open and goes on when the phone locks. Android shows a lasting notification, the iPhone its location sign.
- The free plugin asks iPhone riders for "Always", which is more than we need and puts people off. We would change that.
- Google Play wants a declaration and a short video for this kind of recording, and may ask for its stricter background-location review.

## Privacy
- Nothing new about the ride is stored: the same track, 30 days, the same 500 m rule.
- New: points wait on the phone outside the browser until the ride is saved. They are kept out of iCloud and Google backups, and deleted once sent.
- New: Google and Apple carry the notifications. As now, no message text, no positions. Both go into the privacy policy.
- **Live positions stay off.** An app makes them possible; whether RoadKin ever shows them is a separate decision.

## What else gets better
- **Notifications**: the phone's own, more dependable than a web page's, and iPhone riders don't have to add RoadKin to the home screen first.
- **SOS**: the alert can be marked urgent. Sounding through silent mode needs Apple's special permission, which they may refuse. It still never replaces 112.
- **Service reminders**: km come from whole rides.
- **Later**: crash detection, voice in the headset, offline maps, checks against faked GPS.

## Risks
1. A phone maker's battery saving stops recordings. N3 and N8 look for it on real phones.
2. Apple rejects apps that are only a repackaged website. Recording, notifications and the camera are the answer; it matters most for the public release.
3. Two ways to run RoadKin mean every change is tested in three places.

## Decisions for the project owner
1. Go ahead with N1–N3, or wait until after the beta.
2. Who holds the accounts: a person or an organisation.
3. The costs: $25 now, $99 before N4.
4. Which iPhone can be borrowed regularly.

## Sources, read 29 Dec 2026
- Battery saver: [Android's power management](https://developer.android.com/about/versions/pie/power), [PowerManager](https://developer.android.com/reference/android/os/PowerManager), Android's source ([which requests stay active](https://github.com/aosp-mirror/platform_frameworks_base/blob/master/services/core/java/com/android/server/location/provider/LocationProviderManager.java), [the default rule](https://github.com/aosp-mirror/platform_frameworks_base/blob/master/core/res/res/values/config_battery_saver.xml)), Samsung on [GPS](https://www.samsung.com/au/support/mobile-devices/samsung-galaxy-devices-gps-signal-is-lost/) and [power saving](https://www.samsung.com/us/support/galaxy-battery/optimization/)
- [Apple Developer Program](https://developer.apple.com/programs/), [enrolment](https://developer.apple.com/programs/enroll/), [TestFlight](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview), [background location](https://developer.apple.com/documentation/corelocation/handling-location-updates-in-the-background), [critical alerts](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.usernotifications.critical-alerts), [review guidelines, 4.2](https://developer.apple.com/app-store/review/guidelines/)
- [Google Play fee](https://support.google.com/googleplay/android-developer/answer/6112435), [test tracks](https://support.google.com/googleplay/android-developer/answer/9845334), [12 testers](https://support.google.com/googleplay/android-developer/answer/14151465), [location policy](https://support.google.com/googleplay/android-developer/answer/9799150), [foreground services](https://support.google.com/googleplay/android-developer/answer/13392821), [developer verification](https://developer.android.com/developer-verification/guides/faq)
- [Starting location recording from the open app](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start), [Capacitor requirements](https://capacitorjs.com/docs/getting-started/environment-setup), [the plugin](https://github.com/capacitor-community/background-geolocation), [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions), [Firebase prices](https://firebase.google.com/pricing), [phones that close apps](https://dontkillmyapp.com/)
