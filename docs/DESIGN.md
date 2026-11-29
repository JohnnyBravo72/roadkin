# RoadKin: design system

Source of truth for look and feel: `prototype/index.html` (open it in a browser; it is fully clickable). Port its tokens and patterns; do not redesign without reason.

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
Rules: orange = action, cyan = live, gold = reward, green = success, red = emergency only. Never use red for decoration. Light mode is a "Could" (RK-031); keep everything on tokens so it can be added.

## 3. Typography
- Display: **Big Shoulders Display** 800–900, uppercase, tight line height (headings, tile titles, big numbers). Cyrillic fallback: Oswald.
- Body: **Instrument Sans** 400–700 (fallback Inter).
- Mono: **JetBrains Mono** 500–700 for eyebrows, XP, coordinates, times.
- Scale: 58 / 38 / 24 display; 16 / 15 / 13 / 12 body; eyebrows 11 px, letter-spacing .14em, uppercase.

## 4. Layout and components (all exist in the prototype)
- Phone-first, 18 px side gutter, safe-area insets respected.
- **Tab bar** (floating, rounded 24 px): Home, Quest, *Ride out* (raised orange centre), Map, Adventure. **SOS** round red button docked to its right, always visible after sign-in.
- **Bottom sheet** with drag handle (drag down to close) for details, share, account, SOS.
- **Cards**: night-2, 1 px line border, 20–24 px radius; feature cards use photo + dark gradient.
- **Chips**: pill, ≥ 36 px tall, pressed = paper background with night text.
- **Buttons**: primary orange (54 px), ghost (translucent), small (42 px). Press = scale .97.
- **Toast** top centre, 2.4 s. **Level-up** overlay with confetti for milestones.
- **Tachometer** XP gauge in the Home header.
- **Map pins**: teardrop with icon by kind; riders as round initials with a cyan pulse; your ride-out as an orange pin with departure time.
- Icons: 24 px stroke icons, 1.8 stroke, biker set (helmet, moto, checkered flag, tyre, gauge, binoculars, wrench, beacon). Use one icon library (e.g. Lucide) plus custom biker icons from the prototype's `<symbol>` set.

## 5. Motion
Screen change: slide 26 px + fade, 380 ms, `cubic-bezier(.2,.8,.2,1)`; back navigation slides the other way. Respect `prefers-reduced-motion`.

## 6. Content and tone
Short, plain sentences, rider vocabulary ("ride-out", "Kin", "check in"). Safety copy is calm and direct: "Life in danger? Call 112." Never promise RoadKin replaces emergency services.

## 7. Assets in `prototype/`
- `img/logo.png`: app icon (use for PWA icons and splash)
- `img/photo-*.jpg`: Unsplash photos (free licence; credit maks_d, Adrian Dascal, DM David, Nick van der Vegt)
- `img/martins-*.jpg`, `img/rider-oldtown.jpg`, `img/roadside-help.jpg`, `img/sunset-riders.jpg`, `img/coast-road.jpg`, `img/map-table.jpg`, `img/helmet-phone.jpg`: from the team's deck (persona art)
- `bg.mp4`: sign-in background video. Third-party clip with a creator watermark: replace with your own footage before any public release.
