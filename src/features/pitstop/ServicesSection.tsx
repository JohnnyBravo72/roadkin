import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { pitstopServicePath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { shownCategories } from '../../lib/api/categories'
import { partnerLogoUrl, pitstopPartners } from '../../lib/api/partners'
import { placeCounts } from '../../lib/api/places'
import { inLanguage } from '../quests/questText'
import { PitstopArt } from './PitstopArt'
import { serviceRows, type ServiceRow } from './services'

/**
 * Pitstop's Services (M12 task 2, RK-192): a tile (its cover or drawing on top,
 * name, count and arrow on clean space below) for each category
 * with partners or, without any, OpenStreetMap places, and how many; a category with neither isn't listed (D58). Readable
 * signed out (D32).
 */
export function ServicesSection() {
  const { t, i18n } = useTranslation()
  const [rows, setRows] = useState<ServiceRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    void Promise.all([shownCategories(), pitstopPartners(), placeCounts()]).then(
      ([categories, partners, counts]) => {
        if (!current) return
        // Without the partners the list would be wrong; without the counts it lists partners only.
        setFailed(!categories.ok || !partners.ok)
        if (categories.ok && partners.ok) {
          setRows(serviceRows(categories.value, partners.value, counts.ok ? counts.value : null))
        }
      },
    )
    return () => {
      current = false
    }
  }, [attempt])

  const retry = useCallback(() => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }, [])

  const number = new Intl.NumberFormat(i18n.language)
  return (
    <section className="hub-section" aria-labelledby="pitstop-services">
      <h2 className="h-m" id="pitstop-services">
        {t('pitstop.services.title')}
      </h2>
      {failed ? (
        <div className="pitstop-failed">
          <p className="form-msg" role="alert">
            <Icon name="alert" />
            {t('pitstop.services.failed')}
          </p>
          <button type="button" className="btn btn-ghost" onClick={retry}>
            {t('pitstop.services.retry')}
          </button>
        </div>
      ) : !rows ? (
        <p className="screen-note" aria-busy="true">
          {t('pitstop.services.loading')}
        </p>
      ) : (
        <ul className="service-tiles">
          {rows.map(({ category, count }) => (
            <li key={category.slug}>
              <Link to={pitstopServicePath(category.slug)} className="service-tile">
                {category.coverPath ? (
                  <img
                    className="service-tile__cover"
                    src={partnerLogoUrl(category.coverPath)}
                    alt=""
                  />
                ) : (
                  <PitstopArt slug={category.slug} />
                )}
                <span className="service-tile__body">
                  <b>{inLanguage(category.name, i18n.language)}</b>
                  <span className="service-tile__count num">{number.format(count)}</span>
                  <Icon name="next" className="service-tile__next" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
