import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { pitstopServicePath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { Cover } from '../../components/cover/Cover'
import { placeCounts } from '../../lib/api/places'
import { useKept } from '../../lib/kept/useKept'
import { inLanguage } from '../quests/questText'
import { PitstopArt } from './PitstopArt'
import { serviceRows } from './services'
import { useShownCategories } from './useCategories'
import { usePartners } from './usePartners'

/**
 * Pitstop's Services (M12 task 2, RK-192): a tile (its cover or drawing on top,
 * name, count and arrow on clean space below) for each category
 * with partners or, without any, OpenStreetMap places, and how many; a category with neither isn't listed (D58). Readable
 * signed out (D32).
 */
export function ServicesSection({ wait = false }: { wait?: boolean }) {
  const { t, i18n } = useTranslation()
  const categories = useShownCategories()
  const partners = usePartners()
  const counts = useKept('place-counts', 'public', placeCounts)
  // Without the partners the list would be wrong; without the counts it lists partners only.
  const failed = categories.error !== null || partners.error !== null
  const rows =
    categories.value && partners.value && (counts.value !== undefined || counts.error !== null)
      ? serviceRows(categories.value, partners.value, counts.value ?? null)
      : null
  const retry = () => {
    categories.retry()
    partners.retry()
    counts.retry()
  }

  // Boxes and tiles are never the same element, so a list that arrives above moves only boxes.
  const waiting = !failed && (wait || !rows)
  const number = new Intl.NumberFormat(i18n.language)
  return (
    <section
      key={waiting ? 'wait' : 'ready'}
      className="hub-section"
      aria-labelledby="pitstop-services"
    >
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
      ) : waiting || !rows ? (
        <div className="service-tiles" aria-busy="true">
          <span className="visually-hidden">{t('pitstop.services.loading')}</span>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((key) => (
            <div key={key} className="placeholder service-tile">
              <span className="service-tile__wait" />
              <span className="service-tile__body">
                <span className="placeholder-line" />
                <span className="service-tile__count">&nbsp;</span>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <ul className="service-tiles">
          {rows.map(({ category, count }) => (
            <li key={category.slug}>
              <Link to={pitstopServicePath(category.slug)} className="service-tile">
                <Cover
                  path={category.coverPath}
                  size="small"
                  className="service-tile__cover"
                  none={<PitstopArt slug={category.slug} />}
                />
                <span className="service-tile__body">
                  <b>{inLanguage(category.name, i18n.language)}</b>
                  <span className="service-tile__count num">{number.format(count)}</span>
                  <Icon name="arrow" className="service-tile__next" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
