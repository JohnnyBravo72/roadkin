import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { SoonCard } from '../components/screen/SoonCard'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { PointsSection } from '../features/points/PointsSection'

/**
 * Progress and Awards (from Home): points and the level from M10 task 3; the rings come with M8's
 * recording, badges with M11.
 */
export function ProgressScreen() {
  const { t } = useTranslation()
  const { user } = useAuth()

  return (
    <SubScreen
      title={t('screens.progress.title')}
      intro={t('screens.progress.intro')}
      fallback={paths.home}
    >
      {user ? <PointsSection /> : <p className="screen-note">{t('points.signIn')}</p>}
      <SoonCard
        icon="trophy"
        title={t('screens.progress.badges')}
        text={t('screens.progress.badgesText')}
      />
    </SubScreen>
  )
}
