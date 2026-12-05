# RoadKin: design system

Two sources: the **structure** (which tabs, what each screen holds) comes from the team's two sketches of 5 Dec 2026, the app structure and the Settings screens (kept locally in `docs/inputs/`, git-ignored: they are colleagues' work and the repo is public; PROJECT_PLAN.md §2 and §8 describe them); the **look** (tokens, type, components) from `prototype/index.html` (open it in a browser; it is fully clickable). Port the prototype's tokens and patterns; do not redesign without reason. Where this file and either source differ, this file wins: the compact SOS pill in each app screen's first row (§4) replaces the prototype's round SOS button beside the tab bar and the sketch's extra SOS button on the map.

## 1. Direction
Night-ride, dark-first UI with a warm asphalt base and one strong accent (RoadKin orange from the logo). Big condensed display type for headings, calm body text, real photography (no painted illustrations except Mārtiņš persona art in the prototype). Riders' own photos (bikes, check-ins, completion cards) are the main imagery once they exist.

## 2. Colour tokens (copy into `src/styles/tokens.css`)
```css
:root {
  --night:   #0F0D0C;  /* app background, warm asphalt black */
  --night-2: #1A1715;  /* cards, sheets */
  --night-3: #28231F;  /* inputs, pressed, tracks */
  --line:    rgba(244,235,221,.12);
  --paper:   #F4EBDD;  /* primary text */
  --muted:   #ADA197;  /* secondary text */
  --accent:  #F65A0A;  /* RoadKin orange: primary actions only */
  --on-accent: #160B05;/* text/icons on orange */
  --sos:     #E0283F;  /* SOS and destructive only */
  --sos-text:#FF6E80;  /* red text on dark */
  --visor:   #62E4EA;  /* live things: GPS, routes, riders, recording, focus ring */
  --sun:     #F7C245;  /* points, badges, rewards, "service soon", weather sun */
  --moss:    #86CF84;  /* success, verified, check-ins done */
}
```
Rules: orange = action, cyan = live, gold = reward and "needs attention soon", green = success, red = emergency only (plus the one button that deletes an account for good). Never use red for decoration, for a service that is due, or for a breakdown help request: red belongs to Call 112 and urgent SOS. Light mode is a "Could" (RK-031); keep everything on tokens so it can be added.

## 3. Typography
- Display: **Big Shoulders Display** 800–900, uppercase, tight line height (headings, tile titles, big numbers). Fallback: Oswald.
- Body: **Instrument Sans** 400–700 (fallback Inter).
- Mono: **JetBrains Mono** 500–700 for eyebrows, points, km, coordinates, Plus Codes, times.
- Russian: Big Shoulders Display and Instrument Sans have no Cyrillic, so in Russian (`:lang(ru)`) headings use **Oswald** and body text **Inter** for every letter and digit, never two fonts in one line (PROJECT_PLAN.md M2, decision Y). JetBrains Mono has Cyrillic itself. Russian runs about a quarter longer than English: check headings and buttons at 390×844.
- Scale: 58 / 38 / 24 display; 16 / 15 / 13 / 12 body; eyebrows 11 px, letter-spacing .14em, uppercase.

## 4. Navigation and layout
- Phone-first, 18 px side gutter, safe-area insets respected.
- **First row**: every screen starts with a 44 px row, 14 px below the status bar / notch (`--first-row`). It holds the Back button, or on screens without one the screen title (the five tabs) or the wordmark and language switch (intro, Sign in). In the app its right end (`--sos-reserve`, 76 px) stays free for the SOS pill, so no label or title runs under it; on the intro and Sign in there is no pill and the language switch sits at the right end.
- **Tab bar** (floating, rounded 24 px, full width with 12 px insets): **Home · Quest · Ride · Map · Apex**. Ride is the raised orange centre button (as the prototype's centre button), labelled "Ride" under it. Hidden on the intro, Sign in and the camera, like the SOS pill.
  - The Ride button's icon is the type of the rider's bike (§5, Bike-type icons): the bike picked for today once there is one, else the latest added (decision D17); the generic `moto` icon without a bike. Its accessible name stays "Ride".
  - Tapping the current tab again scrolls it to the top (as built).
- **SOS pill**: red, 64 × 44 px (never under 44 px tall), just the text "SOS" in the display font, with a subtle glow (`--shadow-sos-pill`). Level with the first row (centred on Back where there is one), top right with the 18 px margin, in the same place on every screen once the rider is in the app (signed in or as a guest), the Map and the admin area included. One place only: no second SOS button anywhere, so the hand always knows where it is. Not on the intro or Sign in (every step: create account, code, password reset): instead, Sign in ends with a small, quiet muted link "Emergency? Call 112" that opens the phone dialer (`tel:112`), with the number shown as text. The shell draws the pill once, so it never slides with screen changes and stays put while the screen scrolls.
  - **While scrolled**: a night strip fades in from the top edge to just below the pill, ending in a short fade, so text never shows behind or around it. It disappears at the top and on every new screen.
  - **Offline**: the offline bar takes the very top (status-bar area + 30 px) and pushes the screen down; the pill moves down with the first row, so it stays level with it and is never covered.
  - **Hold 2 seconds** to open SOS: a ring fills around the pill and the phone gives a haptic tick where supported (Android; iPhone has none).
  - **Quick tap**: only the hint toast "Hold to call for help".
  - **Confirm step** ("Open SOS?" with Open SOS / Cancel) instead of the hold for Enter or Space, a screen reader's activation, or a second tap within 3 s of the hint (riders who can't hold).
  - Never inside the SOS sheet; dimmed under any open sheet.

### The five tabs (as in the sketch)
- **Home** (`/`): title "Home", and in the first row a 44 px **bell** just left of the SOS pill's reserved space (from M6, RK-212): it opens the inbox; a gold dot with the count of unread ones (never red). Only on Home, so the SOS pill stays alone everywhere else. Garage card first: cover photo of the bike (night-3 frame with a helmet icon while there is none), "Bike · Status", and "Next service: date / km" in mono (gold when soon). Then full-width rows (the sketch's list): Friends (with the request badge), Progress and Awards, Settings. Groups and Chat join the list only when they ship (R2); no dead rows. A "Next up" card may sit above the rows when something is due today (your ride-out, a challenge deadline, an odometer check).
- **Quest** (`/quest`): "Take quest" card with two tiles, **Thematic** and **Partners**; a wide outlined orange button **Create own quest** (shows "Coming soon" until R2); a **Challenges** card listing active challenges with a progress bar (cyan track, orange fill) and "Challenge name · 2 of 4 checkpoints".
  - Quest list: photo cards with name, theme or partner logo, route km, checkpoint count, beginner tag, points (gold, mono).
  - Quest detail: the route on a map (cyan line, numbered checkpoints), each checkpoint with distance from you and its photo rule, Start quest; during a run, the next checkpoint and Check in.
- **Ride** (`/ride`): **Plan a ride** (full-width button) over three chips **Short (daily)** · **Long** · **Random**; the large round orange **Record** button in the middle (about 180 px; the screen's one big action); under it the **Progress and challenges** card ("312 km this month · Castle trail 2/4"). Your upcoming ride-outs and "Ride-outs near you" follow below the card, so Record stays above the fold.
  - Recording: dark screen, distance and time large in the display font, a cyan live dot, the bike's icon; Pause and Finish as 54 px buttons. Never a speed readout. "Keep RoadKin open on your mount" until Native. "Auto-paused" in gold while stopped. **Battery saving** (Settings › Ride and recording): pure black, only distance and time in muted paper, no map, no animation; a tap brings the full screen back for 10 s.
  - Road report alert while recording (M11, RK-215): a banner below the first row, gold warning icon, "Gravel reported 3 km ahead · 20 min ago", one short sound, gone after 8 s; never over the SOS pill, never red.
  - Bike for today: a bottom sheet with one row per bike (icon, name, photo), the last used one marked.
- **Map** (`/map`): two chips at the top, **Road conditions** (rider reports, later official data) and **Places** (partners, quest checkpoints); the full-bleed map; **Add your report** with two outlined orange buttons **+ Accident** and **+ Observation**. The sketch's Radars chip and "+ Radar" are not built (PROJECT_PLAN.md §7). Pins: reports as gold warning teardrops with an age label (accident uses the alert icon, never red, since it isn't an SOS), partners with their category icon, checkpoints as numbered flags, the rider as a cyan dot. Attribution always visible.
- **Apex** (`/apex`): **Top** with three outlined tiles (Routes · Bikers · Quests; Routes and public Bikers show "Coming soon" until R2, Bikers shows friends in R1), then **Find**: full-width rows Moto schools, Instructors, Shops, Rent, Bike service. Partner page: logo, name, category, description, languages, opening hours, Call / Website / Directions as 54 px buttons, its quests.

### Other screens
- **Settings** (`/settings`, from Home), as in the Settings sketch: a list of full-width rows (54 px, icon, label, chevron), each opening its own screen with Back to Settings. Order: **Account and profile**, **Privacy**, **SOS and emergency**, **Ride and recording**, **Notifications**, **Units and language**, **Help and support**, **About**. A section or row that doesn't work yet is not shown (D39): no "Later" or "Coming soon" rows. Map, Connected devices and Appearance appear when they ship (Native or later). Each screen groups rows under eyebrow headings (the sketch's "Who can see", "Home protection", "Safety"…). On/off rows use a 44 px switch (orange when on); choices open radio rows as in Edit profile, the current value shown muted at the row's right end.
  - **Account and profile**: photo, name and @handle (Edit profile), Login (shows the email or "Google"; read only), Password (Change, by an emailed code), Log out (this phone or all devices), Delete account (muted text row at the end, opening the screen below).
  - **Privacy**: "Who can see" with My profile, My rides (Only me · Friends), My bikes (Only me · Friends · Everyone who can see my profile), My quests and badges, Who can find me; "Home protection" with **Hide ride start and end near home** (on) and a muted line "Others see your routes without their first and last 500 m"; Blocked users. My location is not shown until live location (Native).
  - **SOS and emergency**: Emergency contacts (rows with name, phone, email; Add contact; "Tell them you added them"; a note when a contact has no email: "They'll only hear from you if you tap Text my contacts"). **Medical information** (blood type picker, notes) under a muted note "Kept only on this phone. Shown in your SOS screen for whoever helps you." and a link to set up the phone's own Medical ID. **Who receives my SOS**: Emergency contacts, Friends, Riders nearby as switches, with a line on what an accident changes (Call 112 first).
  - **Ride and recording**: Auto-pause when stopped (switch), Stop recording (Manually · After 30 min without moving), Keep screen on (switch; turning it off shows a gold note that recording stops when the screen locks), Battery saving (switch).
  - **Notifications**: groups as in the sketch, each a switch with a muted one-line hint: Safety (SOS from riders nearby, off until the rider turns it on, D20; Accidents and road reports), Social (Friend requests; Chat and groups with R2), Quest and progress (New quests, off; Challenges and awards), Garage (Maintenance reminders), While riding (**Only safety alerts**, on). If the phone hasn't allowed notifications, a card at the top explains how, and on an iPhone that push needs the installed app.
  - **Units and language**: Distance (km only in R1; the row appears with miles, RK-030) and App language (English · Latviešu · Русский).
  - **Help and support**: FAQ, Contact support, Report a problem; above them a red-outlined box (red because it is about an emergency): "Emergency? Don't use these forms. Hold SOS or call 112." with a Call 112 button. Ask a question (AI assistant) appears only if D36 is built.
  - **About**: app version, Terms of use, Privacy policy, Licences (map data © OpenStreetMap contributors, fonts, photos).
- **Inbox** (`/inbox`, from the Home bell; M6, RK-212): newest first, unread rows with a cyan dot, each row an icon, one line and its age in mono; tapping opens the thing (a request, a ride-out, a challenge). Kept 30 days. Mark all read as a text button. Notifications held back while riding wait here.
- **Edit profile** (`/settings/profile`, Back to Account and profile): a visible label above every field (placeholders only give examples), a short muted note under fields that need one, and choices as full-width radio rows (54 px, label plus muted hint; the chosen one has a brighter edge and an orange dot). Photo: preview beside Choose / Change photo and a Remove photo text button. Save is the one primary button, at the end. From M4 the bike and fuel range fields are gone (bikes live in the Garage).
- **Ask once** (M3): a full-screen card after the first sign-in: "Pick your @handle", then "Can riders find you by name?" with a one-line explanation and two **equal** ghost buttons (same size, same style, neither pre-selected or highlighted): "Yes, find me by name" and "Only by my @handle or QR". Closing it means the second.
- **Garage** (`/garage`, from Home): bike cards (cover photo, type icon, manufacturer and model in the display font, cc, estimated km, service status); Add bike. Bike form: type as an icon grid (2 × 5, 44 px targets, label under each icon), photos as a row of up to 6 thumbnails, service fields grouped under "Service".
- **Friends** (`/friends`): tabs My friends · Requests · Find · My QR. Rider rows: photo, name, @handle, bike, the friend button on the right.
- **Camera** (check-in): full screen, no tab bar, the SOS pill stays; the photo rule as a caption at the top; a 72 px round shutter; GPS accuracy shown in mono ("± 12 m", cyan when good, gold when poor); Retake / Use photo after the shot. No gallery button.
- **Completion card**: the rider's photos in a grid (1, 2, 3 or 4 photos), quest name in the display font, date and points in mono, the RoadKin mark; story (1080×1920) and post (1080×1350). Preview with Share and Download.
- **Progress and Awards**: points balance large in gold (mono), "this season", history rows; badges as round medals in a 3-column grid (earned: full colour on night-3 with a gold ring; not yet: muted outline with progress, e.g. "640 / 1 000 km"). A badge opens a sheet with what it is for and when it was earned. A new badge gets a short moment (scale-in with a gold glow; the prototype's confetti only for big milestones), and nothing for speed.
- **SOS sheet** (bottom sheet, full height, Cancel top right): **1. Where**: a card with the position, accuracy and Plus Code in mono, Copy. **2. What happened**: a 2 × 2 grid of 54 px choices, Accident · Breakdown · Out of fuel · Other (Other adds "Is anyone hurt?" Yes / No). **3. Request help**: the action at the bottom.
  - Urgent (accident or someone hurt): **Call 112** first as the red full-width button with the SOS glow, then "Also alert my people" as a second red button without glow, and one line on who will be alerted.
  - Not urgent: **Ask for help** as the primary orange button, a tick "Also tell my emergency contacts" (off), "Text my contacts" and "Nearest bike service" as ghost buttons; Call 112 as a small red outlined button that is always there.
  - Who will get it, before sending: one muted line from Settings › Who receives my SOS ("Your friends and riders nearby"), with a link to change it; a group switched off isn't named.
  - **For whoever helps you** (below the action, on every state): the medical info from this phone (blood type large in mono, notes), the emergency contacts with a 44 px call button each, and "Set up Medical ID on your phone: it shows on the lock screen". Shown only when there is something to show; never sent.
  - After sending: who was alerted, answers as they arrive ("Jānis is coming · ~15 min"), and **I'm OK** (green).
  - **Help request** (helper side): the rider's photo, name, bike, category and distance; "I can help" (orange) and "Can't now" (ghost).
- **Delete account** (`/settings/delete-account`, from Settings › Account and profile): a card listing what goes and "This can't be undone" in bold; a labelled field for the word (DELETE / DZĒST / УДАЛИТЬ, shown in capitals in the mono font, with a muted "capitals don't matter" note); then the red **Delete my account** button and a ghost **Keep my account**. The red button is dimmed until the word is typed and while offline. This is the only red button outside SOS: `--sos` without the SOS glow (`.btn-danger`).
- **Admin** (`/admin`): plain and dense, still on the tokens: a left list of sections on wide screens (a menu on phones), tables with 44 px rows, forms with the same fields; the map editor full width. The top bar says "Admin" in the eyebrow style so it can't be mistaken for the rider app. The SOS pill stays.

### Components (all exist in the prototype unless noted)
- **Intro** (first launch, RK-029): three slides, each a real photo under a night shade (as on Sign in) with an eyebrow, a display heading and one or two sentences. Dots (44 px targets, the current one a longer bar) go straight to a slide, and so does a sideways swipe; Skip and Next, then Get started. The new slide slides in from its side; focus stays on the button and screen readers hear the new slide.
- **Rider photo** (prototype .avatar): rounded square with a 2 px orange edge on night-3, 58 px (`--r-md`) in cards, 96 px (`--r-lg`) in Edit profile; a muted helmet while there is none or it loads.
- **Bottom sheet** with drag handle (drag down to close) for details, share, account, bike for today, SOS.
- **Cards**: night-2, 1 px line border, 20–24 px radius; feature cards use photo + dark gradient.
- **Chips**: pill, ≥ 36 px tall (44 px touch target), pressed = paper background with night text.
- **Form fields** (prototype `.field`): 54 px, icon on the left, a cyan ring while focused; passwords have a **Show / Hide** button; email codes are typed into a field with spaced digits. Errors are paper text with a gold warning icon, confirmations a green check (not red: red is for emergencies only). Unavailable buttons (offline, busy) are dimmed.
- **Buttons**: primary orange (54 px), outlined orange (54 px, the sketch's secondary actions), ghost (translucent), small (42 px), danger red (54 px, only for deleting for good and SOS). Press = scale .97.
- **Toast** top centre, just below the first row (never over the SOS pill), 2.4 s.
- **Progress bar**: 6 px, night-3 track, orange fill; gold fill for points goals.
- **Map pins**: teardrop with icon by kind; riders as round initials with a cyan pulse; your ride-out as an orange pin with departure time.
- The prototype's XP tachometer and levels are not used (D29).

## 5. Icons
- 24 px stroke icons, 1.8 stroke, from the prototype's `<symbol>` set in `src/components/icons/icons.svg` (helmet, moto, checkered flag, tyre, gauge, binoculars, wrench, beacon…). Add new ones in the same style rather than mixing in a second library.
- **Bike-type icons** (M4, D16): one per type, side view facing right, same 24 px grid and 1.8 stroke, recognisable at 20 px in the tab bar and at 32 px in the Garage: `bike-cruiser` (low seat, raked fork, swept bars; also chopper), `bike-sport` (fairing, clip-ons, tucked tail; also superbike), `bike-naked` (no fairing, upright bars, round lamp), `bike-adventure` (tall, beak, panniers), `bike-touring` (big fairing, top box), `bike-enduro` (high fenders, knobbly wheels; also dual-sport), `bike-offroad` (motocross: number plate, no lights), `bike-scooter` (step-through, small wheels), `bike-classic` (café racer: round tank, bum-stop seat), `bike-other` (the generic `moto`). Drawn in-house as SVG, shown on StyleCheck, reviewed by the team before they ship.
- New icons for R1: camera shutter, checkpoint (numbered flag), badge medal, points coin, odometer, service (wrench with clock), report (warning triangle), partner categories (school, instructor, shop, rent, service).

## 6. Motion
Screen change: slide 26 px + fade, 380 ms, `cubic-bezier(.2,.8,.2,1)`; back navigation slides the other way. Respect `prefers-reduced-motion`. Exception: the SOS hold ring still fills over 2 s with reduced motion on, because it shows progress, not decoration. The recording dot pulses only without reduced motion.

## 7. Content and tone
Short, plain sentences, rider vocabulary ("ride-out", "friends", "check in", "checkpoint"). "Kin" is no longer a word on screen (D12); the app's name and the sign-in line "Find your kin." keep it. Safety copy is calm and direct: "Life in danger? Call 112." Never promise RoadKin replaces emergency services. Help requests for a breakdown or an empty tank say "help", never "emergency" or "alert". Nothing praises speed, distance in one day or riding without breaks (RK-150): badges and challenges talk about places, quests and seasons.

## 8. Assets
- Team sketches (local only, git-ignored; ask the team): `docs/inputs/structure-2026-12-05.jpg` (five tabs and the SOS sheet) and `docs/inputs/settings-2026-12-05.jpg` (the Settings screens). Never commit them or copy their images into the repo.
- `prototype/img/logo.png`: app icon (use for PWA icons and splash)
- `prototype/img/photo-*.jpg`: Unsplash photos (free licence; credit maks_d, Adrian Dascal, DM David, Nick van der Vegt). The intro uses `photo-quest`, `photo-map` and `photo-adventure` as 780 px wide WebP copies in `src/assets/intro/`.
- `prototype/img/martins-*.jpg`, `img/rider-oldtown.jpg`, `img/roadside-help.jpg`, `img/sunset-riders.jpg`, `img/coast-road.jpg`, `img/map-table.jpg`, `img/helmet-phone.jpg`: from the team's deck (persona art)
- `prototype/bg.mp4`: sign-in background video. Third-party clip with a creator watermark: replace with your own footage before any public release.
