import { useEffect, useState } from 'react'
import { bikePhotoUrl } from '../../lib/api/garage'

/** The address to show a bike photo at, once it has loaded; null meanwhile, or without a photo. */
export function useBikePhotoUrl(path: string | null): string | null {
  const [loaded, setLoaded] = useState<{ path: string; url: string | null } | null>(null)

  useEffect(() => {
    if (!path) return
    let current = true
    void bikePhotoUrl(path).then((url) => {
      if (current) setLoaded({ path, url })
    })
    return () => {
      current = false
    }
  }, [path])

  return path && loaded?.path === path ? loaded.url : null
}
