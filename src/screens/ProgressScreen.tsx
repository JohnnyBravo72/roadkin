import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { BadgesSection } from '../features/badges/BadgesSection'
import { useRecordOpen } from '../features/recording/useRecordOpen'
import { RidingSection } from '../features/progress/RidingSection'
import { PointsSection } from '../features/points/PointsSection'

/**
 * Progress and Awards (from Home): points and the level from M10 task 3, badges from M11 task 1;
 * the rings and the year calendar (M8 task 6) on top, for riders who may record (D93).
 */
export function ProgressScreen() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const recordOpen = useRecordOpen(user?.id ?? null)

  return (
    <SubScreen
      title={t('screens.progress.title')}
      intro={t('screens.progress.intro')}
      fallback={paths.home}
      hero={{ photo: null, art: 'medal' }}
    >
      {user ? (
        <>
          {recordOpen ? <RidingSection /> : null}
          <PointsSection />
          <BadgesSection />
        </>
      ) : (
        <p className="screen-note">{t('points.signIn')}</p>
      )}
    </SubScreen>
  )
}
