// chat-photo-cleanup Edge Function (M9b task 3, D83): see handler.ts for what it does.
// Deploy: npx supabase functions deploy chat-photo-cleanup --remote --no-verify-jwt --use-api
// (the database calls it with its own secret, which the handler checks; see supabase/config.jsonc).
import { adminClient } from './admin.ts'
import { createHandler } from './handler.ts'

function setting(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`${name} is missing`)
  return value
}

Deno.serve(
  createHandler({
    // Supabase provides these two to every Edge Function.
    admin: adminClient(setting('SUPABASE_URL'), setting('SUPABASE_SERVICE_ROLE_KEY')),
    // Ours, and only this function's (docs/ARCHITECTURE.md §3).
    secret: setting('CHAT_PHOTO_CLEANUP_SECRET'),
  }),
)
