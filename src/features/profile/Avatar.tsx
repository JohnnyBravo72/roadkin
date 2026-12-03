import { useEffect, useState } from 'react'
import { Icon } from '../../components/icons/Icon'
import { avatarUrl } from '../../lib/api/profile'
import './Avatar.css'

interface AvatarProps {
  /** A stored photo (avatars bucket). */
  path?: string | null
  /** A photo on the phone, not saved yet (takes the place of `path`). */
  src?: string | null
  size?: 'm' | 'l'
  /** Names the photo for screen readers; without it the avatar is decoration. */
  label?: string
}

/** A rider's photo (prototype .avatar), or a helmet while there is none or it loads. */
export function Avatar({ path = null, src = null, size = 'm', label }: AvatarProps) {
  const stored = useStoredAvatar(src ? null : path)
  const url = src ?? stored
  return (
    <span
      className={`avatar avatar--${size}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {url ? <img src={url} alt="" /> : <Icon name="helmet" />}
    </span>
  )
}

function useStoredAvatar(path: string | null): string | null {
  const [loaded, setLoaded] = useState<{ path: string; url: string | null } | null>(null)

  useEffect(() => {
    if (!path) return
    let current = true
    void avatarUrl(path).then((url) => {
      if (current) setLoaded({ path, url })
    })
    return () => {
      current = false
    }
  }, [path])

  return path && loaded?.path === path ? loaded.url : null
}
