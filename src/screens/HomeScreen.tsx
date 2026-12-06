import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { RowLink, RowList } from '../components/screen/RowLink'
import { SoonCard } from '../components/screen/SoonCard'
import { TabScreen } from '../components/screen/TabScreen'

/**
 * Home (RK-163, the team's sketch): the Garage card, then Friends, Progress and Awards, Settings.
 * The Garage card fills in with bikes (M4); Groups and Chat join the list only when they ship.
 */
export function HomeScreen() {
  const { t } = useTranslation()

  return (
    <TabScreen title={t('screens.home.title')}>
      <SoonCard icon="helmet" title={t('screens.garage.title')} text={t('screens.garage.text')} />
      <RowList>
        <RowLink to={paths.kin} icon="users" label={t('kin.title')} />
        <RowLink to={paths.progress} icon="trophy" label={t('screens.progress.title')} />
        <RowLink to={paths.settings} icon="gear" label={t('settings.title')} />
      </RowList>
    </TabScreen>
  )
}
