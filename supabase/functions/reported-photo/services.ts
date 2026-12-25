import { createClient } from '@supabase/supabase-js'
import type { Opened, Services, Target } from './handler.ts'

const CLIENT = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
} as const

/**
 * The function's two clients: the moderator's own session for the database, which decides who may
 * open what and writes the audit entry; and the service role, only to sign a link to the file the
 * database named. The keys come from the environment Supabase gives every Edge Function.
 */
export function services(url: string, anonKey: string, serviceRoleKey: string): Services {
  const admin = createClient(url, serviceRoleKey, CLIENT)
  return {
    async open(token, target: Target): Promise<Opened> {
      const asCaller = createClient(url, anonKey, {
        ...CLIENT,
        global: { headers: { Authorization: `Bearer ${token}` } },
      })
      try {
        const { data, error, status } =
          target.kind === 'report'
            ? await asCaller.rpc('open_reported_photo', { report: target.id })
            : await asCaller.rpc('open_checkin_photo', { checkin: target.id })
        if (!error) return { ok: true, path: typeof data === 'string' ? data : null }
        if (status === 401) return { ok: false, refused: 'unauthorized' }
        if (error.code === '42501' || status === 403) return { ok: false, refused: 'forbidden' }
        return { ok: false, refused: 'failed' }
      } catch {
        return { ok: false, refused: 'failed' }
      }
    },
    async sign(target, path, seconds) {
      try {
        const { data, error } = await admin.storage
          .from(target.kind === 'report' ? 'chat-photos' : 'checkin-photos')
          .createSignedUrl(path, seconds)
        return error || !data?.signedUrl ? null : data.signedUrl
      } catch {
        return null
      }
    },
  }
}
