import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { partnerPath, paths, placePath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { EmptyState } from '../components/art/EmptyState'
import { SubScreen } from '../components/screen/SubScreen'
import { shownCategories, type Category } from '../lib/api/categories'
import { partnerLogoUrl, pitstopPartners, type PitstopPartner } from '../lib/api/partners'
import { placesOf, type OsmPlace } from '../lib/api/places'
import { Km, LookFromControl } from '../features/pitstop/LookFrom'
import { useLookFrom } from '../features/pitstop/useLookFrom'
import { PitstopArt } from '../features/pitstop/PitstopArt'
import { OsmCredit } from '../features/pitstop/OsmCredit'
import { Sponsored } from '../features/pitstop/Sponsored'
import { PlaceActions } from '../features/pitstop/PlaceActions'
import { LIST_LIMIT, nearestFirst, nearestPlace, needsPoint } from '../features/pitstop/services'
import { inLanguage } from '../features/quests/questText'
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
  const { category: slug } = useParams()
  const { t, i18n } = useTranslation()
  // Undefined while loading; null for an address with no category shown.
  const [category, setCategory] = useState<Category | null | undefined>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    void shownCategories().then((result) => {
      if (!current) return
      setFailed(!result.ok)
      if (result.ok) setCategory(result.value.find((one) => one.slug === slug) ?? null)
    })
    return () => {
      current = false
    }
  }, [slug, attempt])

  return (
    <SubScreen
      title={category ? inLanguage(category.name, i18n.language) : t('pitstop.services.title')}
      eyebrow={t('nav.pitstop')}
      fallback={paths.pitstop}
      hero={
        category === null || failed
          ? undefined
          : {
              photo: category?.coverPath ? partnerLogoUrl(category.coverPath) : null,
              art: category ? <PitstopArt slug={category.slug} /> : null,
            }
      }
    >
      {category ? (
        <ServiceList key={category.slug} category={category} />
      ) : failed ? (
        <LoadFailed retry={() => setAttempt((n) => n + 1)} />
      ) : category === null ? (
        <p className="screen-text">{t('pitstop.category.none')}</p>
      ) : (
        <p className="screen-note" aria-busy="true">
          {t('pitstop.category.loading')}
        </p>
      )}
    </SubScreen>
  )
}

function LoadFailed({ retry }: { retry: () => void }) {
  const { t } = useTranslation()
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

function ServiceList({ category }: { category: Category }) {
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
      const own = partners.value.filter((partner) => partner.category === category.slug)
      const kind = category.osmKind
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

  if (failed) return <LoadFailed retry={retry} />
  if (!loaded) {
    return (
      <p className="screen-note" aria-busy="true">
        {t('pitstop.category.loading')}
      </p>
    )
  }
  if (loaded.source === 'none') return <EmptyState art="sign" text={t('pitstop.category.none')} />
  return (
    <>
      <LookFromControl look={look} />
      {loaded.source === 'partners' ? (
        <PartnerList partners={loaded.partners} from={look.from} tow={category.slug === 'tow'} />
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
                <Sponsored partner={partner} />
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
    return <p className="screen-text">{t('pitstop.category.pickFirst', { count: LIST_LIMIT })}</p>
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
      <ul className="card card--flush row-list pitstop-places">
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
