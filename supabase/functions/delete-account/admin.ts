import { createClient } from '@supabase/supabase-js'
import type { AdminClient } from './handler.ts'

/**
 * A Supabase client with the service role, for this function only. The key comes from the
 * environment Supabase gives every Edge Function (SUPABASE_SERVICE_ROLE_KEY); it is never in
 * the repository or the app. No session is kept: every call stands on its own.
 */
export function adminClient(url: string, serviceRoleKey: string): AdminClient {
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}
