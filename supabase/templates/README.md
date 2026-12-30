# Auth email templates

Copies of the email templates on the hosted Supabase project (dashboard: Authentication → Emails → Templates). The hosted project sends what is on the dashboard; the local stack (`npx supabase start`) reads these files and the subjects in `supabase/config.jsonc`. When you change one side, change the other the same way: paste the file's whole content into the template's body, and the subject from `config.jsonc` without the JSON escaping (`\"` becomes `"`).

| Dashboard template | File | Subject (EN · LV · RU), `123456` being the code |
|---|---|---|
| Confirm sign up | `confirmation.html` | 123456 is your RoadKin sign-up code · 123456 ir tavs RoadKin reģistrācijas kods · 123456 — твой код регистрации в RoadKin |
| Magic link or OTP | `magic_link.html` | 123456 is your RoadKin sign-in code · 123456 ir tavs RoadKin pierakstīšanās kods · 123456 — твой код для входа в RoadKin |
| Reset password | `recovery.html` | 123456 is your RoadKin password reset code · 123456 ir tavs RoadKin paroles atjaunošanas kods · 123456 — твой код для сброса пароля RoadKin |

**Language** (docs/PROJECT_PLAN.md M2, decision X). Each subject and body picks one language from the account's user metadata, `{{ .Data.language }}`: `ru` or `lv`; anything else, including no value (accounts from before M2 task 5, a Google account before its first sign-in in the app), gets English. The app saves the language at sign-up, after signing in and when a signed-in rider switches language (`src/features/auth/useAccountLanguage.ts`). A password reset asked while signed out comes in the language last saved on the account.

**Design.** A dark header with the logo, an orange line, the code large in a dark box, one line on what it is for, the expiry, "Didn't ask for this? Ignore this email", and a small footer; at most 480 px wide.
- Email-safe: tables and inline styles, system fonts only (no web fonts), no scripts and no links. The `<style>` block only gives the dark colours to mail apps that follow the email's own dark mode (Apple Mail, for one); others darken a light email themselves.
- The code is text, shown once: spaced with `letter-spacing`, so copying it gives the six digits. The subject starts with it, so Gmail offers "Copy code". The hidden first `<div>` is the inbox preview (the expiry).
- Colours come from `src/styles/tokens.css`.
- The logo is `public/email/roadkin-logo.png` (`npm run email-logo` draws it: the app icon and the wordmark, as a picture since emails can't use the app's fonts). GitHub Pages serves it at `https://johnnybravo72.github.io/roadkin/email/roadkin-logo.png` once it is on main; the app's offline cache leaves it out. With pictures blocked, its alt text "RoadKin" shows in light letters on the header.
- Each file starts with its texts: English, replaced for `lv` or `ru`. The layout after `<!DOCTYPE html>` is the same in all three files. Go's `html/template` removes HTML comments, so the templates have none (and no Outlook-only markup).

Rules (docs/ARCHITECTURE.md §6):
- Every email carries a code, `{{ .Token }}`, that the rider types into the app; never a link (`{{ .ConfirmationURL }}`). A link only completes in the browser that asked for it, which breaks the installed iPhone app.
- **A template must never fail to render.** Supabase renders subject and body with Go's `html/template`; an error at that point sends no email, and a sign-up is rolled back. Riders can write anything into their own metadata, so the templates first turn the value into text (`printf "%v"`) and only compare it, never print it.
- `check_templates.go` renders every template and subject the same way for ten kinds of metadata (CI runs it: `go run supabase/templates/check_templates.go`). It checks the language of each email and subject, that the fallback is exactly the English email, that no Latvian or Russian text was left in English, the code (once in the body, first in the subject), the colours, the logo (address, alt text, proportions), that the three layouts match, and that nothing needs a download besides the logo.
- **Before pasting a change on the dashboard, look at it:** `go run supabase/templates/check_templates.go -out test-results/email-previews/html`, then `npm run email-previews` writes screenshots of every email in EN, LV and RU (light, dark, pictures blocked, wide) into `test-results/email-previews/`.
- "1 hour" / "1 stundu" / "1 час" matches the email code expiry (Authentication → Sign In / Providers → Email, 3600 s). Change the wording if the expiry changes.
- Invite user, Change email address and Reauthentication are not customised yet: nothing in the app uses them.
- The templates are editable only with custom SMTP (decision D9 in docs/PROJECT_PLAN.md). Prettier leaves these files alone, so they stay exactly as pasted on the dashboard.
