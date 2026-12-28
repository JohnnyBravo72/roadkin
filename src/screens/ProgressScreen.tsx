import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { BadgesSection } from '../features/badges/BadgesSection'
import { PointsSection } from '../features/points/PointsSection'

/**
 * Progress and Awards (from Home): points and the level from M10 task 3, badges from M11 task 1;
 * the rings come with M8's recording.
 */
export function ProgressScreen() {
  const { t } = useTranslation()
  const { user } = useAuth()

  return (
    <SubScreen
      title={t('screens.progress.title')}
      intro={t('screens.progress.intro')}
      fallback={paths.home}
      hero={{ photo: null, art: 'medal' }}
    >
      {user ? (
        <>
          <PointsSection />
          <BadgesSection />
        </>
      ) : (
        <p className="screen-note">{t('points.signIn')}</p>
      )}
    </SubScreen>
  )
}
