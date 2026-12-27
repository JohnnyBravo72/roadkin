import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { topPath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { GroupHeading } from '../../components/screen/RowLink'
import './Pitstop.css'

/**
 * Pitstop's Top (M12 task 2, part 2; RK-194, D61): outlined tiles opening Routes (saves in 30 days,
 * since M12 task 4), Bikers (the rider and their friends this month) and Quests (completions in 30
 * days).
 */
export function TopSection() {
  const { t } = useTranslation()
  return (
    <section aria-labelledby="pitstop-top">
      <GroupHeading>
        <span id="pitstop-top">{t('pitstop.top.title')}</span>
      </GroupHeading>
      <div className="top-tiles">
        <Link to={topPath('routes')} className="top-tile top-tile--wide">
          <Icon name="route" />
          <b>{t('pitstop.top.routes')}</b>
          <span>{t('pitstop.top.routesHint')}</span>
        </Link>
        <Link to={topPath('bikers')} className="top-tile">
          <Icon name="users" />
          <b>{t('pitstop.top.bikers')}</b>
          <span>{t('pitstop.top.bikersHint')}</span>
        </Link>
        <Link to={topPath('quests')} className="top-tile">
          <Icon name="flag" />
          <b>{t('pitstop.top.quests')}</b>
          <span>{t('pitstop.top.questsHint')}</span>
        </Link>
      </div>
    </section>
  )
}
