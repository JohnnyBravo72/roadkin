// reported-photo Edge Function (M9b task 6, part 2, D83): see handler.ts for what it does.
// Deploy: npx supabase functions deploy reported-photo --remote --no-verify-jwt --use-api
// (the database checks the moderator's session itself; see supabase/config.jsonc).
import { createHandler } from './handler.ts'
import { services } from './services.ts'

/** Pages that may call the function: the app on GitHub Pages and local development. */
const ALLOWED_ORIGINS = [
  'https://johnnybravo72.github.io',
  // The Android app's pages.
  'https://localhost',
  'http://localhost:5173',
  'http://localhost:4173',
] as const

function setting(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`${name} is missing`)
  return value
}

// Supabase provides all three to every Edge Function; this function has no secret of its own.
Deno.serve(
  createHandler({
    services: services(
      setting('SUPABASE_URL'),
      setting('SUPABASE_ANON_KEY'),
      setting('SUPABASE_SERVICE_ROLE_KEY'),
    ),
    allowedOrigins: ALLOWED_ORIGINS,
  }),
)
