import { useEffect, useState } from 'react'
import { groupPhotoUrl } from '../../lib/api/groupPhotos'

/** The address of a group's stored photo once it has loaded, else null (the badge shows initials). */
export function useGroupPhoto(path: string | null): string | null {
  const [loaded, setLoaded] = useState<{ path: string; url: string | null } | null>(null)
  useEffect(() => {
    if (!path) return
    let current = true
    void groupPhotoUrl(path).then((url) => {
      if (current) setLoaded({ path, url })
    })
    return () => {
      current = false
    }
  }, [path])
  return path && loaded?.path === path ? loaded.url : null
}
