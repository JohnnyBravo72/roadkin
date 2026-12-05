# Auth email templates

Copies of the email templates on the hosted Supabase project (dashboard: Authentication → Emails → Templates). The hosted project sends what is on the dashboard; the local stack (`npx supabase start`) reads these files and the subjects in `supabase/config.jsonc`. When you change one side, change the other the same way: paste the file's whole content into the template's body, and the subject from `config.jsonc` without the JSON escaping (`\"` becomes `"`).

| Dashboard template | File | Subject in English · Latvian · Russian |
|---|---|---|
| Confirm sign up | `confirmation.html` | Confirm your RoadKin email · Apstiprini RoadKin e-pastu · Подтверди e-mail для RoadKin |
| Magic link or OTP | `magic_link.html` | Your RoadKin sign-in code · Tavs RoadKin pieteikšanās kods · Твой код для входа в RoadKin |
| Reset password | `recovery.html` | Reset your RoadKin password · Atjauno RoadKin paroli · Сброс пароля RoadKin |

**Language** (docs/PROJECT_PLAN.md M2, decision X). Each subject and body picks one language from the account's user metadata, `{{ .Data.language }}`: `ru`, `lv` or `en`. Anything else, including no value (accounts from before M2 task 5, a Google account before its first sign-in in the app), gets all three, English first. The app saves the language at sign-up, after signing in and when a signed-in rider switches language (`src/features/auth/useAccountLanguage.ts`). A password reset asked while signed out comes in the language last saved on the account.

Rules (docs/ARCHITECTURE.md §6):
- Every email carries a code, `{{ .Token }}`, that the rider types into the app; never a link (`{{ .ConfirmationURL }}`). A link only completes in the browser that asked for it, which breaks the installed iPhone app.
- **A template must never fail to render.** Supabase renders subject and body with Go's `html/template`; an error at that point sends no email, and a sign-up is rolled back. Riders can write anything into their own metadata, so the templates first turn the value into text (`printf "%v"`) and only compare it, never print it. `check_templates.go` renders every template and subject the same way for ten kinds of metadata (CI runs it: `go run supabase/templates/check_templates.go`).
- Each language is one `{{ define }}` block, written once and used both alone and in the three-language version.
- "1 hour" / "1 stundu" / "1 час" matches the email code expiry (Authentication → Sign In / Providers → Email, 3600 s). Change the wording if the expiry changes.
- Invite user, Change email address and Reauthentication are not customised yet: nothing in the app uses them.
- The templates are editable only with custom SMTP (decision D9 in docs/PROJECT_PLAN.md). Prettier leaves these files alone, so they stay exactly as pasted on the dashboard.
