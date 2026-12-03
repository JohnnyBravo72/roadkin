# Auth email templates

Copies of the email templates on the hosted Supabase project (dashboard: Authentication → Emails → Templates). The hosted project sends what is on the dashboard; the local stack (`npx supabase start`) reads these files through `supabase/config.jsonc`. When you change one side, change the other the same way.

| Dashboard template | File | Subject |
|---|---|---|
| Confirm sign up | `confirmation.html` | Confirm your RoadKin email · Apstiprini RoadKin e-pastu |
| Magic link or OTP | `magic_link.html` | Your RoadKin sign-in code · Tavs RoadKin pieteikšanās kods |
| Reset password | `recovery.html` | Reset your RoadKin password · Atjauno RoadKin paroli |

Rules (docs/ARCHITECTURE.md §6):
- Every email carries a code, `{{ .Token }}`, that the rider types into the app; never a link (`{{ .ConfirmationURL }}`). A link only completes in the browser that asked for it, which breaks the installed iPhone app.
- English first, then Latvian.
- "1 hour" matches the email code expiry (Authentication → Sign In / Providers → Email, 3600 s). Change the wording if the expiry changes.
- Invite user, Change email address and Reauthentication are not customised yet: nothing in the app uses them.
- The templates are editable only with custom SMTP (decision D9 in docs/PROJECT_PLAN.md). Prettier leaves these files alone, so they stay exactly as pasted on the dashboard.
