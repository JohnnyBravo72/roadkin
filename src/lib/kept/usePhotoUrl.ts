import { useEffect, useState } from 'react'

/** Addresses this visit has shown; a path always names the same photo. In memory only. */
const shown = new Map<string, string>()

/**
 * A private photo's address (a rider's, a group's or a bike's): at once when this visit has shown
 * it. Undefined while it is on its way, so nothing stands in for it; null without a photo, or when
 * it can't be loaded.
 */
export function usePhotoUrl(
  load: (path: string) => Promise<string | null>,
  path: string | null,
): string | null | undefined {
  const [loaded, setLoaded] = useState<{ path: string; url: string | null } | null>(null)
  useEffect(() => {
    if (!path) return
    let current = true
    void load(path).then((url) => {
      if (url) shown.set(path, url)
      else shown.delete(path)
      if (current) setLoaded({ path, url })
    })
    return () => {
      current = false
    }
  }, [load, path])
  if (!path) return null
  return loaded?.path === path ? loaded.url : shown.get(path)
}
