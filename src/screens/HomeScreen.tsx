import { useTranslation } from 'react-i18next'
import { kinTabPath, paths } from '../app/paths'
import { RowLink, RowList } from '../components/screen/RowLink'
import { SoonCard } from '../components/screen/SoonCard'
import { TabScreen } from '../components/screen/TabScreen'
import { useAuth } from '../features/auth/authContext'
import { useKinRequests } from '../features/kin/useKinRequests'

/**
 * Home (RK-163, the team's sketch): the Garage card, then Friends (with the count of requests
 * waiting, live), Progress and Awards, Settings. The Garage card fills in with bikes (M4);
 * Groups and Chat join the list only when they ship.
 */
export function HomeScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()
  const { state } = useKinRequests(status === 'signedIn')
  const waiting =
    status === 'signedIn' && state.status === 'ready' ? state.requests.incoming.length : 0

  return (
    <TabScreen title={t('screens.home.title')}>
      <SoonCard icon="helmet" title={t('screens.garage.title')} text={t('screens.garage.text')} />
      <RowList>
        <RowLink
          to={waiting > 0 ? kinTabPath('requests') : paths.kin}
          icon="users"
          label={t('kin.title')}
          badge={waiting}
          badgeLabel={t('kin.requests.badge', { count: waiting })}
        />
        <RowLink to={paths.progress} icon="trophy" label={t('screens.progress.title')} />
        <RowLink to={paths.settings} icon="gear" label={t('settings.title')} />
      </RowList>
    </TabScreen>
  )
}
