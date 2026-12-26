import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { partnerPath, paths, placePath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { partnerLogoUrl, pitstopPartners, type PitstopPartner } from '../lib/api/partners'
import { placesOf, type OsmPlace } from '../lib/api/places'
import { Km, LookFromControl } from '../features/pitstop/LookFrom'
import { useLookFrom } from '../features/pitstop/useLookFrom'
import { OsmCredit } from '../features/pitstop/OsmCredit'
import { PlaceActions } from '../features/pitstop/PlaceActions'
import {
  isService,
  LIST_LIMIT,
  nearestFirst,
  nearestPlace,
  needsPoint,
  OSM_KIND,
} from '../features/pitstop/services'
import type { PartnerCategory } from '../lib/api/partners'
import '../features/pitstop/Pitstop.css'

type Loaded =
  | { source: 'partners'; partners: PitstopPartner[] }
  | { source: 'osm'; places: OsmPlace[] }
  | { source: 'none' }

/**
 * One Services category (M12 task 2, RK-192…RK-194): its partners, nearest first; without any,
 * OpenStreetMap places, at most 50, nearest first and marked as such, with the credit at the end
 * (D58). Bike evacuation shows each number as a Call button. Readable signed out (D32).
 */
export function PitstopServiceScreen() {
  const { category } = useParams()
  const { t } = useTranslation()
  const known = isService(category)
  return (
    <SubScreen
      title={known ? t(`pitstop.services.${category}`) : t('pitstop.services.title')}
      eyebrow={t('nav.pitstop')}
      fallback={paths.pitstop}
    >
      {known ? (
        <ServiceList category={category} />
      ) : (
        <p className="screen-text">{t('pitstop.category.none')}</p>
      )}
    </SubScreen>
  )
}

function ServiceList({ category }: { category: PartnerCategory }) {
  const { t } = useTranslation()
  const look = useLookFrom()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    void (async () => {
      const partners = await pitstopPartners()
      if (!current) return
      if (!partners.ok) return setFailed(true)
      const own = partners.value.filter((partner) => partner.category === category)
      const kind = OSM_KIND[category]
      if (own.length > 0 || !kind) {
        return setLoaded(own.length ? { source: 'partners', partners: own } : { source: 'none' })
      }
      const places = await placesOf(kind)
      if (!current) return
      if (!places.ok) return setFailed(true)
      setLoaded(places.value.length ? { source: 'osm', places: places.value } : { source: 'none' })
    })()
    return () => {
      current = false
    }
  }, [category, attempt])

  const retry = useCallback(() => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }, [])

  if (failed) {
    return (
      <div className="pitstop-failed">
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('pitstop.category.failed')}
        </p>
        <button type="button" className="btn btn-ghost" onClick={retry}>
          {t('pitstop.services.retry')}
        </button>
      </div>
    )
  }
  if (!loaded) {
    return (
      <p className="screen-note" aria-busy="true">
        {t('pitstop.category.loading')}
      </p>
    )
  }
  if (loaded.source === 'none') return <p className="screen-text">{t('pitstop.category.none')}</p>
  return (
    <>
      <LookFromControl look={look} />
      {loaded.source === 'partners' ? (
        <PartnerList partners={loaded.partners} from={look.from} tow={category === 'tow'} />
      ) : (
        <PlaceList places={loaded.places} from={look.from} />
      )}
    </>
  )
}

function PartnerList({
  partners,
  from,
  tow,
}: {
  partners: PitstopPartner[]
  from: [number, number] | null
  tow: boolean
}) {
  const { i18n } = useTranslation()
  const near = nearestFirst(
    partners,
    (partner) => {
      const place = nearestPlace(partner, from)
      return place ? [place.lng, place.lat] : null
    },
    (partner) => partner.name,
    from,
    partners.length,
    i18n.language,
  )
  return (
    <ul className="pitstop-list">
      {near.map(({ item: partner, km }) => {
        const place = nearestPlace(partner, from)
        return (
          <li key={partner.id} className="card pitstop-partner">
            <Link to={partnerPath(partner.id)} className="pitstop-partner__link">
              {partner.logoPath ? (
                <img
                  className="pitstop-partner__logo"
                  src={partnerLogoUrl(partner.logoPath)}
                  alt=""
                />
              ) : null}
              <span className="pitstop-partner__body">
                <b>{partner.name}</b>
                {place ? <span className="pitstop-partner__address">{place.address}</span> : null}
              </span>
              <Km km={km} />
            </Link>
            {tow ? (
              <PlaceActions
                name={partner.name}
                phone={partner.phone}
                website={null}
                point={null}
                callFirst
              />
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

function PlaceList({ places, from }: { places: OsmPlace[]; from: [number, number] | null }) {
  const { t, i18n } = useTranslation()
  if (needsPoint(places, from)) {
    return (
      <>
        <p className="screen-text">{t('pitstop.category.pickFirst', { count: LIST_LIMIT })}</p>
        <OsmCredit note={t('pitstop.category.fromOsm')} />
      </>
    )
  }
  const near = nearestFirst(
    places,
    (place) => place.point,
    (place) => place.name ?? '',
    from,
    LIST_LIMIT,
    i18n.language,
  )
  return (
    <>
      <p className="eyebrow pitstop-source">{t('pitstop.category.fromOsm')}</p>
      <ul className="card row-list pitstop-places">
        {near.map(({ item: place, km }) => (
          <li key={place.id}>
            <Link to={placePath(place.kind, place.id)} className="row-link">
              <span className="row-link__label">{place.name}</span>
              <Km km={km} />
              <Icon name="next" className="row-link__chevron" />
            </Link>
          </li>
        ))}
      </ul>
      <OsmCredit />
    </>
  )
}
