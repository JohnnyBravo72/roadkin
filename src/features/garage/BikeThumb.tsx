import { Icon } from '../../components/icons/Icon'
import type { Bike } from '../../lib/api/garage'
import { bikeTypeIcon } from './bikeTypes'
import { useBikePhotoUrl } from './useBikePhotoUrl'

interface BikeThumbProps {
  bike: Pick<Bike, 'type' | 'photos'>
  /** Which photo: the cover by default. */
  path?: string
  className?: string
}

/** A bike's photo, or its type's icon on night-3 when there is none; empty while it loads. Decorative. */
export function BikeThumb({ bike, path, className }: BikeThumbProps) {
  const url = useBikePhotoUrl(path ?? bike.photos[0]?.path ?? null)
  return (
    <span className={className ? `bike-thumb ${className}` : 'bike-thumb'} aria-hidden="true">
      {url ? (
        <img src={url} alt="" />
      ) : url === null ? (
        <Icon name={bikeTypeIcon(bike.type)} />
      ) : null}
    </span>
  )
}
