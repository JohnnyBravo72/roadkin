import { useEffect, useState } from 'react'
import { Icon } from '../../components/icons/Icon'
import { saveBikePhotoSize, type Bike } from '../../lib/api/garage'
import { bikeTypeIcon } from './bikeTypes'
import { homePhoto, homePhotoNow, type HomePhoto } from './homeGarageCache'
import './Garage.css'

/** Sizes saved during this visit, so a photo's size is sent once. */
const sizesSaved = new Set<string>()

/**
 * Home's cover photo: shown during this visit already, else the phone's copy, else downloaded
 * (and kept on the phone for next time). Null meanwhile, or when it can't be had.
 */
function useHomePhoto(path: string | null): HomePhoto | null {
  const [loaded, setLoaded] = useState<{ path: string; photo: HomePhoto | null } | null>(null)

  useEffect(() => {
    if (!path) return
    let current = true
    void homePhoto(path).then((photo) => {
      if (current) setLoaded({ path, photo })
    })
    return () => {
      current = false
    }
  }, [path])

  if (!path) return null
  if (loaded?.path === path && loaded.photo) return loaded.photo
  return homePhotoNow(path)
}

/**
 * Home's main bike photo, whole (found task F5): never cropped, so the bike is never cut off. The
 * card takes the photo's own shape up to a height that keeps the whole card above the tab bar
 * (Garage.css, .home-photo); a taller photo (portrait) is shown whole, with the same photo
 * blurred filling the sides. Decorative, like every bike photo. The Garage keeps its square
 * thumbnails (BikeThumb).
 *
 * There at once (F7): the shape comes from the size stored with the photo, so the card is right
 * from its first frame, and the photo from this visit or the phone's copy. Only a photo
 * downloaded now (the first time on this phone, or a new one) waits on the card's background and
 * fades in. A photo uploaded before sizes were stored is measured once it has loaded, and its
 * size saved.
 */
export function HomeBikePhoto({ bike }: { bike: Pick<Bike, 'type' | 'photos'> }) {
  const cover = bike.photos[0] ?? null
  const photo = useHomePhoto(cover?.path ?? null)
  // Measured once it has loaded, for a photo without a stored size.
  const [measured, setMeasured] = useState<{ url: string; ratio: number } | null>(null)
  // The photo whose load event has fired: a fresh one fades in then.
  const [shown, setShown] = useState<string | null>(null)

  const stored = cover?.width && cover.height ? cover.width / cover.height : null
  const ratio = stored ?? (photo && measured?.url === photo.url ? measured.ratio : null)
  const fading = photo?.fresh === true
  const classes = ['home-photo', fading && 'is-fresh', fading && shown === photo?.url && 'is-shown']

  return (
    <span
      className={classes.filter(Boolean).join(' ')}
      aria-hidden="true"
      style={ratio ? { aspectRatio: String(ratio) } : undefined}
    >
      {photo ? (
        <>
          <img className="home-photo__fill" src={photo.url} alt="" />
          <img
            className="home-photo__img"
            src={photo.url}
            alt=""
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget
              setShown(photo.url)
              if (naturalWidth <= 0 || naturalHeight <= 0) return
              setMeasured({ url: photo.url, ratio: naturalWidth / naturalHeight })
              if (cover && cover.width === null && !sizesSaved.has(cover.id)) {
                sizesSaved.add(cover.id)
                void saveBikePhotoSize(cover.id, naturalWidth, naturalHeight)
              }
            }}
          />
        </>
      ) : cover ? null : (
        // No photo: the bike type's icon. While a photo loads, the card's background.
        <Icon name={bikeTypeIcon(bike.type)} />
      )}
    </span>
  )
}
