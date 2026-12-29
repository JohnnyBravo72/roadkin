import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { paths, questPath, pitstopServicePath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { partnerLogoUrl, pitstopPartner, type PitstopPartner } from '../lib/api/partners'
import { partnerQuests, type QuestCard } from '../lib/api/quests'
import { Km } from '../features/pitstop/LookFrom'
import { useLookFrom } from '../features/pitstop/useLookFrom'
import { openState } from '../features/pitstop/hours'
import { HoursTable, OpenChip } from '../features/pitstop/OpeningHours'
import { useLiveNow } from '../features/live/liveContext'
import { Sponsored } from '../features/pitstop/Sponsored'
import { PitstopArt } from '../features/pitstop/PitstopArt'
import { PlaceActions } from '../features/pitstop/PlaceActions'
import { nearestFirst } from '../features/pitstop/services'
import { useCategories } from '../features/pitstop/useCategories'
import { inLanguage } from '../features/quests/questText'
import '../features/pitstop/Pitstop.css'

/** The languages spoken there, in the rider's language ("latviešu, English"). */
function languageNames(codes: string[], language: string): string {
  const names = new Intl.DisplayNames([language], { type: 'language' })
  return codes.map((code) => names.of(code) ?? code).join(', ')
}

/**
 * A partner's page in Pitstop (M12 task 2, RK-193): its cover behind the name, how far and whether
 * it is open, one main button with Call and Website beside it, then the logo, description and
 * languages, each place with its address and hours (nearest first when the rider shared where to
 * look from), photos and quests. Readable signed out (D32).
 */
export function PitstopPartnerScreen() {
  const { partnerId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const look = useLookFrom()
  const [partner, setPartner] = useState<PitstopPartner | null | undefined>(undefined)
  const [quests, setQuests] = useState<QuestCard[]>([])
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    void Promise.all([pitstopPartner(partnerId), partnerQuests(partnerId)]).then(([one, own]) => {
      if (!current) return
      setFailed(!one.ok)
      if (one.ok) setPartner(one.value)
      if (own.ok) setQuests(own.value)
    })
    return () => {
      current = false
    }
  }, [partnerId])

  const language = i18n.language
  const now = new Date(useLiveNow())
  const places = nearestFirst(
    partner?.places ?? [],
    (place) => [place.lng, place.lat],
    (place) => place.address,
    look.from,
    partner?.places.length,
    language,
  )
  const nearest = places[0]
  // With one place, the page is that place's: its distance, Open now and Directions lead.
  const only = places.length === 1 ? nearest?.item : undefined
  const title = partner ? partner.name : t('pitstop.partner.title')
  // None while its category is hidden: the page still opens, under Pitstop.
  const categories = useCategories()
  const category = categories?.find((one) => one.slug === partner?.category)
  const cover = partner?.coverPath ?? category?.coverPath
  const fallback = category ? pitstopServicePath(category.slug) : paths.pitstop

  return (
    <SubScreen
      title={title}
      eyebrow={category ? inLanguage(category.name, language) : t('nav.pitstop')}
      fallback={fallback}
      hero={{
        photo: cover ? partnerLogoUrl(cover) : null,
        // Its category's drawing, once it is known there is no cover.
        art:
          partner === undefined || !categories ? null : (
            <PitstopArt slug={partner?.category ?? ''} />
          ),
      }}
    >
      {failed ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('pitstop.category.failed')}
        </p>
      ) : partner === undefined ? (
        <p className="screen-note" aria-busy="true">
          {t('pitstop.category.loading')}
        </p>
      ) : partner === null ? (
        <p className="screen-text">{t('pitstop.partner.notFound')}</p>
      ) : (
        <>
          <div className="fact-chips">
            <Km km={nearest?.km ?? null} />
            <OpenChip state={only?.openingHours ? openState(only.openingHours, now) : null} />
            <Sponsored partner={partner} />
          </div>
          <PlaceActions
            name={(only && inLanguage(only.name, language)) || partner.name}
            phone={partner.phone}
            website={partner.website}
            point={only ? [only.lng, only.lat] : null}
            callFirst={partner.category === 'tow'}
          />
          <div className="card pitstop-about">
            {partner.logoPath ? (
              <img className="pitstop-about__logo" src={partnerLogoUrl(partner.logoPath)} alt="" />
            ) : null}
            {inLanguage(partner.description, language) ? (
              <p className="pitstop-about__text">{inLanguage(partner.description, language)}</p>
            ) : null}
            {partner.languages.length ? (
              <p className="screen-note">
                {t('pitstop.partner.languages', {
                  languages: languageNames(partner.languages, language),
                })}
              </p>
            ) : null}
          </div>
          {places.map(({ item: place, km }) => {
            const name = inLanguage(place.name, language)
            return (
              <section
                key={place.id}
                className="card pitstop-place"
                aria-label={name || place.address}
              >
                {name ? <b>{name}</b> : null}
                <p className="pitstop-place__address">
                  <Icon name="pin" />
                  <span>{place.address}</span>
                  {only ? null : <Km km={km} />}
                </p>
                {only || !place.openingHours ? null : (
                  <OpenChip state={openState(place.openingHours, now)} />
                )}
                {place.openingHours ? <HoursTable days={place.openingHours} /> : null}
                {only ? null : (
                  <PlaceActions
                    name={name || partner.name}
                    phone={null}
                    website={null}
                    point={[place.lng, place.lat]}
                    quiet
                  />
                )}
              </section>
            )
          })}
          {partner.photoPaths.length ? (
            <section className="pitstop-quests" aria-labelledby="pitstop-photos">
              <h2 className="eyebrow" id="pitstop-photos">
                {t('pitstop.partner.photos')}
              </h2>
              <ul className="partner-photos">
                {partner.photoPaths.map((path, index) => (
                  <li key={path}>
                    <img
                      src={partnerLogoUrl(path)}
                      alt={t('pitstop.partner.photo', { number: index + 1, name: partner.name })}
                      loading="lazy"
                    />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {quests.length ? (
            <section className="pitstop-quests" aria-labelledby="pitstop-quests">
              <h2 className="eyebrow" id="pitstop-quests">
                {t('pitstop.partner.quests')}
              </h2>
              <ul className="card card--flush row-list">
                {quests.map((quest) => (
                  <li key={quest.id}>
                    <Link to={questPath(quest.id)} className="row-link">
                      <Icon name="flag" className="row-link__icon" />
                      <span className="row-link__label">{inLanguage(quest.title, language)}</span>
                      <Icon name="next" className="row-link__chevron" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </SubScreen>
  )
}
