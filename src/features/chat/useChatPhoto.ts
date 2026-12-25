import { useEffect, useState } from 'react'
import { chatPhotoUrl } from '../../lib/api/chat'

/** The address of a chat photo's file once it has loaded; null meanwhile, or when it can't. */
export function useChatPhoto(path: string | null): { url: string | null; failed: boolean } {
  const [loaded, setLoaded] = useState<{ path: string; url: string | null } | null>(null)
  useEffect(() => {
    if (!path) return
    let current = true
    void chatPhotoUrl(path).then((url) => {
      if (current) setLoaded({ path, url })
    })
    return () => {
      current = false
    }
  }, [path])
  const done = path !== null && loaded?.path === path
  return { url: done ? loaded.url : null, failed: done && loaded.url === null }
}
