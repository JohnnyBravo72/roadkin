// notify Edge Function (RK-206): see handler.ts for what it does.
// Deploy: npx supabase functions deploy notify --remote --no-verify-jwt --use-api
// (the database calls it with a shared secret, which the handler checks; see supabase/config.jsonc).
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
    // These are ours (docs/ARCHITECTURE.md §3).
    secret: setting('NOTIFY_SECRET'),
    vapid: {
      publicKey: setting('VAPID_PUBLIC_KEY'),
      privateKey: setting('VAPID_PRIVATE_KEY'),
      subject: 'https://johnnybravo72.github.io/roadkin/',
    },
  }),
)
