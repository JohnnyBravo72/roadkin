import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { paths, pitstopServicePath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { PLACE_KINDS, placesOf, type OsmPlace, type PlaceKind } from '../lib/api/places'
import { Km } from '../features/pitstop/LookFrom'
import { useLookFrom } from '../features/pitstop/useLookFrom'
import { partnerLogoUrl } from '../lib/api/partners'
import { openState, osmWeek } from '../features/pitstop/hours'
import { HoursTable, OpenChip } from '../features/pitstop/OpeningHours'
import { useLiveNow } from '../features/live/liveContext'
import { PitstopArt } from '../features/pitstop/PitstopArt'
import { OsmCredit } from '../features/pitstop/OsmCredit'
import { PlaceActions } from '../features/pitstop/PlaceActions'
import { useCategories } from '../features/pitstop/useCategories'
import { inLanguage } from '../features/quests/questText'
import { kmBetween } from '../features/quests/distance'
import '../features/pitstop/Pitstop.css'

const isKind = (value: string | undefined): value is PlaceKind =>
  (PLACE_KINDS as readonly string[]).includes(value ?? '')

/**
 * An OpenStreetMap place's page (M12 task 2, D58): its category's cover or artwork behind
 * the name, how far and whether it is open, Directions with Call and Website beside it, its hours
 * in plain words (as OpenStreetMap writes them when they are unusual), a note that the details may be out of
 * date, and "© OpenStreetMap contributors" at the bottom. Readable signed out (D32).
 */
export function PitstopPlaceScreen() {
  const { kind, placeId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const look = useLookFrom()
  const [place, setPlace] = useState<OsmPlace | null | undefined>(undefined)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!isKind(kind)) return
    let current = true
    void placesOf(kind).then((result) => {
      if (!current) return
      setFailed(!result.ok)
      if (result.ok) setPlace(result.value.find((p) => p.id === placeId) ?? null)
    })
    return () => {
      current = false
    }
  }, [kind, placeId])

  const categories = useCategories()
  const category = categories?.find((one) => one.osmKind === kind)
  const name = place?.name ?? t('pitstop.place.title')
  const now = new Date(useLiveNow())
  const week = place?.openingHours ? osmWeek(place.openingHours) : null
  return (
    <SubScreen
      title={name}
      eyebrow={category ? inLanguage(category.name, i18n.language) : t('nav.pitstop')}
      fallback={category ? pitstopServicePath(category.slug) : paths.pitstop}
      hero={{
        photo: category?.coverPath ? partnerLogoUrl(category.coverPath) : null,
        art: categories ? <PitstopArt slug={category?.slug ?? ''} /> : null,
      }}
    >
      {!isKind(kind) || place === null ? (
        <p className="screen-text">{t('pitstop.place.notFound')}</p>
      ) : failed ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('pitstop.category.failed')}
        </p>
      ) : place === undefined ? (
        <p className="screen-note" aria-busy="true">
          {t('pitstop.category.loading')}
        </p>
      ) : (
        <>
          <div className="fact-chips">
            {look.from ? <Km km={kmBetween(look.from, place.point)} /> : null}
            <OpenChip state={week ? openState(week.days, now) : null} />
          </div>
          <PlaceActions
            name={name}
            phone={place.phone}
            website={place.website}
            point={place.point}
          />
          <div className="card pitstop-about">
            {week ? (
              <HoursTable days={week.days} holidays={week.holidays} />
            ) : place.openingHours ? (
              <div className="pitstop-osm-hours">
                <span className="eyebrow">{t('pitstop.partner.hours')}</span>
                <p className="num">{place.openingHours}</p>
              </div>
            ) : null}
            <p className="screen-note">{t('pitstop.place.outOfDate')}</p>
          </div>
          <OsmCredit />
        </>
      )}
    </SubScreen>
  )
}
