// delete-account Edge Function (RK-027): see handler.ts for what it does.
// Deploy: npx supabase functions deploy delete-account --remote --no-verify-jwt --use-api
// (the handler checks the rider's session itself; see supabase/config.jsonc).
import { adminClient } from './admin.ts'
import { createHandler } from './handler.ts'

/** Pages that may call the function: the app on GitHub Pages and local development. */
const ALLOWED_ORIGINS = [
  'https://johnnybravo72.github.io',
  // The Android app's pages.
  'https://localhost',
  'http://localhost:5173',
  'http://localhost:4173',
] as const

// Supabase provides both to every Edge Function.
const url = Deno.env.get('SUPABASE_URL')
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
if (!url || !serviceRoleKey) {
  throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are missing')
}

Deno.serve(
  createHandler({ admin: adminClient(url, serviceRoleKey), allowedOrigins: ALLOWED_ORIGINS }),
)
