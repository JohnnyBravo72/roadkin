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
import { PartnerHours } from '../features/pitstop/OpeningHours'
import { Sponsored } from '../features/pitstop/Sponsored'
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
 * A partner's page in Pitstop (M12 task 2, RK-193): logo, name, category, description, languages,
 * Call and Website, each place with its address, opening hours and Directions (nearest first when
 * the rider shared where to look from), and its quests. Readable signed out (D32).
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
  const title = partner ? partner.name : t('pitstop.partner.title')
  // None while its category is hidden: the page still opens, under Pitstop.
  const category = useCategories()?.find((one) => one.slug === partner?.category)
  const fallback = category ? pitstopServicePath(category.slug) : paths.pitstop

  return (
    <SubScreen
      title={title}
      eyebrow={category ? inLanguage(category.name, language) : t('nav.pitstop')}
      fallback={fallback}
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
          {partner.coverPath ? (
            <img className="pitstop-cover" src={partnerLogoUrl(partner.coverPath)} alt="" />
          ) : null}
          <div className="card pitstop-about">
            <Sponsored partner={partner} />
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
          <PlaceActions
            name={partner.name}
            phone={partner.phone}
            website={partner.website}
            point={null}
            callFirst={partner.category === 'tow'}
          />
          {nearestFirst(
            partner.places,
            (place) => [place.lng, place.lat],
            (place) => place.address,
            look.from,
            partner.places.length,
            language,
          ).map(({ item: place, km }) => {
            const name = inLanguage(place.name, language)
            return (
              <section
                key={place.id}
                className="card pitstop-place"
                aria-label={name || place.address}
              >
                {name ? <b>{name}</b> : null}
                <p className="pitstop-place__address">
                  {place.address} <Km km={km} />
                </p>
                {place.openingHours ? <PartnerHours hours={place.openingHours} /> : null}
                <PlaceActions
                  name={name || partner.name}
                  phone={null}
                  website={null}
                  point={[place.lng, place.lat]}
                />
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
