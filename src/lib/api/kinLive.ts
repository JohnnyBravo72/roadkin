import { supabase } from '../supabase'

/**
 * Live Friends lists (M3.3a; supabase/migrations/*_kin_live.sql, docs/ARCHITECTURE.md §5). The
 * database sends an empty private broadcast, event 'kin', to a rider's own topic (rider:<id>)
 * when their requests, friends or blocks changed; only that rider may join the topic. The
 * broadcast carries nothing: the app asks the Friends functions again. A rider is never told
 * about a decline or a block by someone else, so nothing here can give one away.
 */
export function watchKinChanges(riderId: string, onChange: () => void): () => void {
  const client = supabase()
  const channel = client.channel(`rider:${riderId}`, { config: { private: true } })
  let joined = false
  channel
    .on('broadcast', { event: 'kin' }, () => onChange())
    .subscribe((status) => {
      if (status !== 'SUBSCRIBED') return
      // Joined again after a lost connection: a change may have been missed meanwhile.
      if (joined) onChange()
      joined = true
    })
  return () => {
    void client.removeChannel(channel)
  }
}
