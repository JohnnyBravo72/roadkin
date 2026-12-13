import { useState } from 'react'
import { Icon } from '../../components/icons/Icon'
import type { Bike } from '../../lib/api/garage'
import { bikeTypeIcon } from './bikeTypes'
import { useBikePhotoUrl } from './useBikePhotoUrl'
import './Garage.css'

/**
 * Home's main bike photo, whole (found task F5): never cropped, so the bike is never cut off. The
 * card takes the photo's own shape up to a height that keeps the whole card above the tab bar
 * (Garage.css, .home-photo); a taller photo (portrait) is shown whole, with the same photo
 * blurred filling the sides. Decorative, like every bike photo. The Garage keeps its square
 * thumbnails (BikeThumb).
 */
export function HomeBikePhoto({ bike }: { bike: Pick<Bike, 'type' | 'photos'> }) {
  const url = useBikePhotoUrl(bike.photos[0]?.path ?? null)
  // The photo's own width / height, once it has loaded.
  const [shape, setShape] = useState<{ url: string; ratio: number } | null>(null)
  const ratio = url && shape?.url === url ? shape.ratio : null

  return (
    <span
      className="home-photo"
      aria-hidden="true"
      style={ratio ? { aspectRatio: String(ratio) } : undefined}
    >
      {url ? (
        <>
          <img className="home-photo__fill" src={url} alt="" />
          <img
            className="home-photo__img"
            src={url}
            alt=""
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget
              if (naturalWidth > 0 && naturalHeight > 0)
                setShape({ url, ratio: naturalWidth / naturalHeight })
            }}
          />
        </>
      ) : (
        <Icon name={bikeTypeIcon(bike.type)} />
      )}
    </span>
  )
}
