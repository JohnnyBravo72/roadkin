import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { pitstopServicePath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { GroupHeading, RowLink, RowList } from '../../components/screen/RowLink'
import { pitstopPartners } from '../../lib/api/partners'
import { placeCounts } from '../../lib/api/places'
import { OsmCredit } from './OsmCredit'
import { SERVICE_ICONS, serviceRows, type ServiceRow } from './services'

/**
 * Pitstop's Services (M12 task 2, RK-192): a row for each category with partners or, without
 * any, OpenStreetMap places, with how many; a category with neither isn't listed (D58). Readable
 * signed out (D32).
 */
export function ServicesSection() {
  const { t, i18n } = useTranslation()
  const [rows, setRows] = useState<ServiceRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    void Promise.all([pitstopPartners(), placeCounts()]).then(([partners, counts]) => {
      if (!current) return
      // Without the partners the list would be wrong; without the counts it lists partners only.
      setFailed(!partners.ok)
      if (partners.ok) setRows(serviceRows(partners.value, counts.ok ? counts.value : null))
    })
    return () => {
      current = false
    }
  }, [attempt])

  const retry = useCallback(() => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }, [])

  const count = new Intl.NumberFormat(i18n.language)
  return (
    <section aria-labelledby="pitstop-services">
      <GroupHeading>
        <span id="pitstop-services">{t('pitstop.services.title')}</span>
      </GroupHeading>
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
        <>
          <RowList>
            {rows.map((row) => (
              <RowLink
                key={row.category}
                to={pitstopServicePath(row.category)}
                icon={SERVICE_ICONS[row.category]}
                label={t(`pitstop.services.${row.category}`)}
                value={count.format(row.count)}
              />
            ))}
          </RowList>
          {rows.some((row) => row.source === 'osm') ? (
            <OsmCredit note={t('pitstop.services.osmNote')} />
          ) : null}
        </>
      )}
    </section>
  )
}
