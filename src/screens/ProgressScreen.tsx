import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { SoonCard } from '../components/screen/SoonCard'
import { SubScreen } from '../components/screen/SubScreen'

/** Progress and Awards (from Home): rings from M8, points and badges with quests (M10). */
export function ProgressScreen() {
  const { t } = useTranslation()

  return (
    <SubScreen
      title={t('screens.progress.title')}
      intro={t('screens.progress.intro')}
      fallback={paths.home}
    >
      <SoonCard
        icon="ticket"
        title={t('screens.progress.points')}
        text={t('screens.progress.pointsText')}
      />
      <SoonCard
        icon="trophy"
        title={t('screens.progress.badges')}
        text={t('screens.progress.badgesText')}
      />
    </SubScreen>
  )
}
