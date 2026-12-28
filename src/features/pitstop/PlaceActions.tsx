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
 * One main button and the rest beside it (visual refresh, 28 Dec 2026): Directions, with Call and
 * Website as smaller ones; without a place to go to, the first there is takes the main place. Each
 * only when there is something to open. Directions hands the place's point to the phone's maps app
 * only on a tap. `callFirst`: Bike evacuation's number is the main button, written out.
 */
export function PlaceActions({
  name,
  phone,
  website,
  point,
  callFirst = false,
  quiet = false,
}: {
  name: string
  phone: string | null
  website: string | null
  point: LngLat | null
  callFirst?: boolean
  /** Not the page's main button (one of a partner's several places). */
  quiet?: boolean
}) {
  const { t } = useTranslation()
  const tel = phone ? telHref(phone) : null
  const directions = point ? directionsHere(point, name) : null
  const call = tel && {
    key: 'call',
    href: tel,
    icon: 'phone' as const,
    text: t('pitstop.place.call'),
  }
  const all = [
    callFirst && call ? { ...call, text: t('pitstop.place.callNumber', { phone }) } : null,
    directions && {
      key: 'directions',
      href: directions,
      icon: 'route' as const,
      text: t('pitstop.place.directions'),
    },
    callFirst ? null : call,
    website && {
      key: 'website',
      href: website,
      icon: 'globe' as const,
      text: t('pitstop.place.website'),
    },
  ].filter((action) => !!action)
  if (all.length === 0) return null
  return (
    <div className="place-actions">
      {all.map(({ key, href, icon, text }, index) => (
        <a
          key={key}
          href={href}
          className={
            index > 0
              ? 'btn btn-ghost place-actions__side'
              : quiet
                ? 'btn btn-ghost'
                : 'btn btn-primary'
          }
          {...beside(href)}
        >
          <Icon name={icon} />
          {text}
        </a>
      ))}
    </div>
  )
}
