import { Icon } from '../../components/icons/Icon'
import { avatarUrl } from '../../lib/api/profile'
import { usePhotoUrl } from '../../lib/kept/usePhotoUrl'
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

/** A rider's photo (prototype .avatar), or a helmet when there is none; empty while it loads. */
export function Avatar({ path = null, src = null, size = 'm', label }: AvatarProps) {
  const stored = usePhotoUrl(avatarUrl, src ? null : path)
  const url = src ?? stored
  return (
    <span
      className={`avatar avatar--${size}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {url ? <img src={url} alt="" /> : url === null ? <Icon name="helmet" /> : null}
    </span>
  )
}
