import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { fetchAskingAge } from './ageQuestion'
import type { Database } from './database.types'

let client: SupabaseClient<Database> | null = null

/** Whether this build has the Supabase URL and public key (every real build does). */
export function hasSupabaseConfig(): boolean {
  return Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)
}

/**
 * Where the session is kept on the phone. The library's own default, named here because the app
 * looks there when the library can't renew a session without a network (src/lib/api/auth.ts).
 */
export function sessionStorageKey(): string {
  const url = import.meta.env.VITE_SUPABASE_URL
  return url ? `sb-${new URL(url).hostname.split('.')[0]}-auth-token` : ''
}

/**
 * The one Supabase client, created on first use from the public URL and key (never a secret).
 * Sign-in uses the PKCE flow: Google returns with a one-time `?code=` that the client exchanges
 * and then removes from the address. Email sign-in uses codes typed into the app, so it works
 * in an installed iPhone app too (no link has to come back to the same browser).
 */
export function supabase(): SupabaseClient<Database> {
  if (client) return client
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) {
    throw new Error('VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be set (see .env.example).')
  }
  client = createClient<Database>(url, key, {
    global: { fetch: fetchAskingAge },
    auth: {
      flowType: 'pkce',
      storageKey: sessionStorageKey(),
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  })
  return client
}
