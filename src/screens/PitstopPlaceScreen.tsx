import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { paths, pitstopServicePath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { PLACE_KINDS, placesOf, type OsmPlace, type PlaceKind } from '../lib/api/places'
import { Km } from '../features/pitstop/LookFrom'
import { useLookFrom } from '../features/pitstop/useLookFrom'
import { OsmCredit } from '../features/pitstop/OsmCredit'
import { PlaceActions } from '../features/pitstop/PlaceActions'
import { useCategories } from '../features/pitstop/useCategories'
import { inLanguage } from '../features/quests/questText'
import { kmBetween } from '../features/quests/distance'
import '../features/pitstop/Pitstop.css'

const isKind = (value: string | undefined): value is PlaceKind =>
  (PLACE_KINDS as readonly string[]).includes(value ?? '')

/**
 * An OpenStreetMap place's page (M12 task 2, D58): its name, how far, opening hours as
 * OpenStreetMap writes them, Call, Directions and Website, a note that the details may be out of
 * date, and "© OpenStreetMap contributors". Readable signed out (D32).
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

  const category = useCategories()?.find((one) => one.osmKind === kind)
  const name = place?.name ?? t('pitstop.place.title')
  return (
    <SubScreen
      title={name}
      eyebrow={category ? inLanguage(category.name, i18n.language) : t('nav.pitstop')}
      fallback={category ? pitstopServicePath(category.slug) : paths.pitstop}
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
          <div className="card pitstop-about">
            <p className="eyebrow pitstop-source">{t('pitstop.category.fromOsm')}</p>
            {look.from ? (
              <p className="pitstop-place__address">
                <Km km={kmBetween(look.from, place.point)} />
              </p>
            ) : null}
            {place.openingHours ? (
              <div className="pitstop-osm-hours">
                <span className="eyebrow">{t('pitstop.partner.hours')}</span>
                <p className="num">{place.openingHours}</p>
              </div>
            ) : null}
            <p className="screen-note">{t('pitstop.place.outOfDate')}</p>
          </div>
          <PlaceActions
            name={name}
            phone={place.phone}
            website={place.website}
            point={place.point}
          />
          <OsmCredit />
        </>
      )}
    </SubScreen>
  )
}
