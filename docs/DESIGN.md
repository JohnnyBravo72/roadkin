# RoadKin: design system

Source of truth for look and feel: `prototype/index.html` (open it in a browser; it is fully clickable). Port its tokens and patterns; do not redesign without reason. Where this file and the prototype differ, this file wins: the compact SOS pill in each app screen's first row (§4) replaces the prototype's round SOS button beside the tab bar.

## 1. Direction
Night-ride, dark-first UI with a warm asphalt base and one strong accent (RoadKin orange from the logo). Big condensed display type for headings, calm body text, real photography (no painted illustrations except Mārtiņš persona art in the prototype).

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
  --visor:   #62E4EA;  /* live things: GPS, routes, riders, focus ring */
  --sun:     #F7C245;  /* XP, rewards, weather sun */
  --moss:    #86CF84;  /* success, verified, check-ins done */
}
```
Rules: orange = action, cyan = live, gold = reward, green = success, red = emergency only (plus the one button that deletes an account for good). Never use red for decoration. Light mode is a "Could" (RK-031); keep everything on tokens so it can be added.

## 3. Typography
- Display: **Big Shoulders Display** 800–900, uppercase, tight line height (headings, tile titles, big numbers). Fallback: Oswald.
- Body: **Instrument Sans** 400–700 (fallback Inter).
- Mono: **JetBrains Mono** 500–700 for eyebrows, XP, coordinates, times.
- Russian: Big Shoulders Display and Instrument Sans have no Cyrillic, so in Russian (`:lang(ru)`) headings use **Oswald** and body text **Inter** for every letter and digit, never two fonts in one line (PROJECT_PLAN.md M2, decision Y). JetBrains Mono has Cyrillic itself. Russian runs about a quarter longer than English: check headings and buttons at 390×844.
- Scale: 58 / 38 / 24 display; 16 / 15 / 13 / 12 body; eyebrows 11 px, letter-spacing .14em, uppercase.

## 4. Layout and components (all exist in the prototype)
- Phone-first, 18 px side gutter, safe-area insets respected.
- **First row**: every screen starts with a 44 px row, 14 px below the status bar / notch (`--first-row`). It holds the Back button, or on screens without one the eyebrow (Home) or the wordmark and language switch (intro, Sign in). In the app its right end (`--sos-reserve`, 76 px) stays free for the SOS pill, so no label or title runs under it; on the intro and Sign in there is no pill and the language switch sits at the right end.
- **SOS pill**: red, 64 × 44 px (never under 44 px tall), just the text "SOS" in the display font, with a subtle glow (`--shadow-sos-pill`). Level with the first row (centred on Back where there is one), top right with the 18 px margin, in the same place on every screen once the rider is in the app (signed in or as a guest). Not on the intro or Sign in (every step: create account, code, password reset): instead, Sign in ends with a small, quiet muted link "Emergency? Call 112" that opens the phone dialer (`tel:112`), with the number shown as text. The shell draws the pill once, so it never slides with screen changes and stays put while the screen scrolls.
  - **While scrolled**: a night strip fades in from the top edge to just below the pill, ending in a short fade, so text never shows behind or around it. It disappears at the top and on every new screen.
  - **Offline**: the offline bar takes the very top (status-bar area + 30 px) and pushes the screen down; the pill moves down with the first row, so it stays level with it and is never covered.
  - **Hold 2 seconds** to open SOS: a ring fills around the pill and the phone gives a haptic tick where supported (Android; iPhone has none).
  - **Quick tap**: only the hint toast "Hold to call for help".
  - **Confirm step** ("Open SOS?" with Open SOS / Cancel) instead of the hold for Enter or Space, a screen reader's activation, or a second tap within 3 s of the hint (riders who can't hold).
  - Never inside the SOS sheet; dimmed under any open sheet. The SOS sheet always offers "Call 112".
- **Tab bar** (floating, rounded 24 px, full width with 12 px insets): Home, Quest, *Ride out* (raised orange centre), Map, Adventure. Hidden on the intro and Sign in, like the SOS pill.
- **Intro** (first launch, RK-029): three slides, each a real photo under a night shade (as on Sign in) with an eyebrow, a display heading and one or two sentences. Dots (44 px targets, the current one a longer bar) go straight to a slide, and so does a sideways swipe; Skip and Next, then Get started. The new slide slides in from its side; focus stays on the button and screen readers hear the new slide.
- **Rider photo** (prototype .avatar): rounded square with a 2 px orange edge on night-3, 58 px (`--r-md`) in cards, 96 px (`--r-lg`) in Edit profile; a muted helmet while there is none or it loads.
- **Garage profile card** (signed in): photo, name in the display font, motorcycle and who sees the profile (small muted lines with icons), then Edit profile. A new profile adds one line inviting the rider to fill it in.
- **Edit profile** (`/garage/profile`, Back to Garage): a visible label above every field (placeholders only give examples), a short muted note under fields that need one, and choices as full-width radio rows (54 px, label plus muted hint; the chosen one has a brighter edge and an orange dot). Photo: preview beside Choose / Change photo and a Remove photo text button. Save is the one primary button, at the end.
- **Delete account** (`/garage/delete-account`, from a ghost button at the end of the Garage account card, below the sign-out options): a card listing what goes and "This can't be undone" in bold; a labelled field for the word (DELETE / DZĒST, shown in capitals in the mono font, with a muted "capitals don't matter" note); then the red **Delete my account** button and a ghost **Keep my account**. The red button is dimmed until the word is typed and while offline. This is the only red button outside SOS: `--sos` without the SOS glow (`.btn-danger`).
- **Bottom sheet** with drag handle (drag down to close) for details, share, account, SOS.
- **Cards**: night-2, 1 px line border, 20–24 px radius; feature cards use photo + dark gradient.
- **Chips**: pill, ≥ 36 px tall, pressed = paper background with night text.
- **Form fields** (prototype `.field`): 54 px, icon on the left, a cyan ring while focused; passwords have a **Show / Hide** button; email codes are typed into a field with spaced digits. Errors are paper text with a gold warning icon, confirmations a green check (not red: red is for emergencies only). Unavailable buttons (offline, busy) are dimmed.
- **Buttons**: primary orange (54 px), ghost (translucent), small (42 px), danger red (54 px, only for deleting for good). Press = scale .97.
- **Toast** top centre, just below the first row (never over the SOS pill), 2.4 s. **Level-up** overlay with confetti for milestones.
- **Tachometer** XP gauge in the Home header.
- **Map pins**: teardrop with icon by kind; riders as round initials with a cyan pulse; your ride-out as an orange pin with departure time.
- Icons: 24 px stroke icons, 1.8 stroke, biker set (helmet, moto, checkered flag, tyre, gauge, binoculars, wrench, beacon). Use one icon library (e.g. Lucide) plus custom biker icons from the prototype's `<symbol>` set.

## 5. Motion
Screen change: slide 26 px + fade, 380 ms, `cubic-bezier(.2,.8,.2,1)`; back navigation slides the other way. Respect `prefers-reduced-motion`. Exception: the SOS hold ring still fills over 2 s with reduced motion on, because it shows progress, not decoration.

## 6. Content and tone
Short, plain sentences, rider vocabulary ("ride-out", "Kin", "check in"). Safety copy is calm and direct: "Life in danger? Call 112." Never promise RoadKin replaces emergency services.

## 7. Assets in `prototype/`
- `img/logo.png`: app icon (use for PWA icons and splash)
- `img/photo-*.jpg`: Unsplash photos (free licence; credit maks_d, Adrian Dascal, DM David, Nick van der Vegt). The intro uses `photo-quest`, `photo-map` and `photo-adventure` as 780 px wide WebP copies in `src/assets/intro/`.
- `img/martins-*.jpg`, `img/rider-oldtown.jpg`, `img/roadside-help.jpg`, `img/sunset-riders.jpg`, `img/coast-road.jpg`, `img/map-table.jpg`, `img/helmet-phone.jpg`: from the team's deck (persona art)
- `bg.mp4`: sign-in background video. Third-party clip with a creator watermark: replace with your own footage before any public release.
