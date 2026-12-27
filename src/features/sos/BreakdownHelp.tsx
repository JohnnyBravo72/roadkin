import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { pitstopPartners, type PitstopPartner } from '../../lib/api/partners'
import { placesOf, type OsmPlace } from '../../lib/api/places'
import type { LngLat } from '../map/mapStyle'
import { Km } from '../pitstop/LookFrom'
import { OsmCredit } from '../pitstop/OsmCredit'
import { PlaceActions } from '../pitstop/PlaceActions'
import { Sponsored } from '../pitstop/Sponsored'
import { nearestFirst, nearestPlace } from '../pitstop/services'
import type { SosPosition } from './useSosPosition'

/** At most this many Bike evacuation numbers in the sheet, nearest first. */
const TOW_SHOWN = 3

interface Found {
  tow: PitstopPartner[]
  service: PitstopPartner[]
  osm: OsmPlace[]
}

/**
 * Breakdown in the SOS sheet (M12 task 2, part 3; RK-237, RK-005): Bike evacuation's numbers and
 * the nearest bike service, from Pitstop's partners or, without any, OpenStreetMap. Measured on the
 * phone from the position the sheet shows; nothing is sent. Calm wording, under Call 112 and the
 * help request; with nothing to show, or no network, the sheet is as before.
 */
export function BreakdownHelp({ position }: { position: SosPosition | null }) {
  const { t, i18n } = useTranslation()
  const [found, setFound] = useState<Found | null>(null)

  useEffect(() => {
    let current = true
    void (async () => {
      const partners = await pitstopPartners()
      if (!current || !partners.ok) return
      const tow = partners.value.filter((p) => p.category === 'tow' && p.phone)
      const service = partners.value.filter((p) => p.category === 'service')
      const osm = service.length ? null : await placesOf('service')
      if (!current) return
      setFound({ tow, service, osm: osm?.ok ? osm.value : [] })
    })()
    return () => {
      current = false
    }
  }, [])

  if (!found) return null
  const from: LngLat | null = position ? [position.lng, position.lat] : null
  const pointOf = (partner: PitstopPartner): LngLat | null => {
    const place = nearestPlace(partner, from)
    return place ? [place.lng, place.lat] : null
  }
  const tow = nearestFirst(found.tow, pointOf, (p) => p.name, from, TOW_SHOWN, i18n.language)
  const partner = nearestFirst(found.service, pointOf, (p) => p.name, from, 1, i18n.language)[0]
  const osm = partner
    ? undefined
    : nearestFirst(
        found.osm,
        (p) => p.point,
        (p) => p.name ?? '',
        from,
        1,
        i18n.language,
      )[0]
  if (tow.length === 0 && !partner && !osm) return null

  return (
    <section className="card sos-where breakdown-help" aria-labelledby="sos-bike-home">
      <h3 className="eyebrow" id="sos-bike-home">
        {t('sos.bikeHome.title')}
      </h3>
      {tow.length ? (
        <div className="breakdown-help__part">
          <b>{t('sos.bikeHome.tow')}</b>
          {tow.map(({ item, km }) => (
            <div key={item.id} className="breakdown-help__row">
              <span>
                {item.name} <Km km={km} /> <Sponsored partner={item} />
              </span>
              <PlaceActions
                name={item.name}
                phone={item.phone}
                website={null}
                point={null}
                callFirst
              />
            </div>
          ))}
        </div>
      ) : null}
      {partner || osm ? (
        <div className="breakdown-help__part">
          <b>{t('sos.bikeHome.service')}</b>
          {partner ? (
            <div className="breakdown-help__row">
              <span>
                {partner.item.name} <Km km={partner.km} /> <Sponsored partner={partner.item} />
              </span>
              <PlaceActions
                name={partner.item.name}
                phone={partner.item.phone}
                website={null}
                point={pointOf(partner.item)}
              />
            </div>
          ) : osm ? (
            <div className="breakdown-help__row">
              <span>
                {osm.item.name} <Km km={osm.km} />
              </span>
              <PlaceActions
                name={osm.item.name ?? ''}
                phone={osm.item.phone}
                website={null}
                point={osm.item.point}
              />
              <OsmCredit note={t('pitstop.category.fromOsm')} />
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
