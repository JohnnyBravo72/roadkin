import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import type { LngLat } from '../map/mapStyle'
import { directionsHere } from '../rideOut/directions'
import { telHref } from './services'

/** A web link opens beside the app; a geo: link hands over to the maps app. */
const beside = (href: string) =>
  href.startsWith('https:') || href.startsWith('http:')
    ? { target: '_blank', rel: 'noopener noreferrer' }
    : {}

/**
 * Call, Website and Directions as 54 px buttons (DESIGN.md, Pitstop), each only when there is
 * something to open. Directions hands the place's point to the phone's maps app only on a tap.
 * `callFirst`: Bike evacuation's number comes before everything else, as the main button.
 */
export function PlaceActions({
  name,
  phone,
  website,
  point,
  callFirst = false,
}: {
  name: string
  phone: string | null
  website: string | null
  point: LngLat | null
  callFirst?: boolean
}) {
  const { t } = useTranslation()
  const tel = phone ? telHref(phone) : null
  const directions = point ? directionsHere(point, name) : null
  if (!tel && !website && !directions) return null
  return (
    <div className="place-actions">
      {tel ? (
        <a href={tel} className={callFirst ? 'btn btn-primary' : 'btn btn-ghost'}>
          <Icon name="phone" />
          {callFirst ? t('pitstop.place.callNumber', { phone }) : t('pitstop.place.call')}
        </a>
      ) : null}
      {directions ? (
        <a href={directions} className="btn btn-ghost" {...beside(directions)}>
          <Icon name="route" />
          {t('pitstop.place.directions')}
        </a>
      ) : null}
      {website ? (
        <a href={website} className="btn btn-ghost" {...beside(website)}>
          <Icon name="globe" />
          {t('pitstop.place.website')}
        </a>
      ) : null}
    </div>
  )
}
