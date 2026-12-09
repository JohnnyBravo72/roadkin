import { useEffect, useState } from 'react'
import { Icon } from '../../components/icons/Icon'
import { bikePhotoUrl, type Bike } from '../../lib/api/garage'
import { bikeTypeIcon } from './bikeTypes'

interface BikeThumbProps {
  bike: Pick<Bike, 'type' | 'photos'>
  /** Which photo: the cover by default. */
  path?: string
  className?: string
}

/** A bike's photo, or its type's icon on night-3 while there is none or it loads. Decorative. */
export function BikeThumb({ bike, path, className }: BikeThumbProps) {
  const photo = path ?? bike.photos[0]?.path ?? null
  const [loaded, setLoaded] = useState<{ path: string; url: string | null } | null>(null)

  useEffect(() => {
    if (!photo) return
    let current = true
    void bikePhotoUrl(photo).then((url) => {
      if (current) setLoaded({ path: photo, url })
    })
    return () => {
      current = false
    }
  }, [photo])

  const url = photo && loaded?.path === photo ? loaded.url : null
  return (
    <span className={className ? `bike-thumb ${className}` : 'bike-thumb'} aria-hidden="true">
      {url ? <img src={url} alt="" /> : <Icon name={bikeTypeIcon(bike.type)} />}
    </span>
  )
}
