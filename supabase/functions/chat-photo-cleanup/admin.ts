import { createClient } from '@supabase/supabase-js'
import type { AdminClient } from './handler.ts'

/**
 * A Supabase client with the service role, for this function only (as delete-account/admin.ts).
 * The key comes from the environment Supabase gives every Edge Function.
 */
export function adminClient(url: string, serviceRoleKey: string): AdminClient {
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }) as unknown as AdminClient
}
