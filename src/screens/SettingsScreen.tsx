import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { RowLink, RowList } from '../components/screen/RowLink'
import { SubScreen } from '../components/screen/SubScreen'

/**
 * Settings (from Home), as in the team's Settings sketch: only the sections that work so far
 * (D39). Ride and recording, Help and support join when their milestones ship.
 */
export function SettingsScreen() {
  const { t } = useTranslation()

  return (
    <SubScreen title={t('settings.title')} fallback={paths.home}>
      <RowList>
        <RowLink to={paths.account} icon="user" label={t('settings.account.title')} />
        <RowLink to={paths.privacy} icon="lock" label={t('settings.privacy.title')} />
        <RowLink to={paths.sos} icon="sos" label={t('settings.sos.title')} />
        <RowLink to={paths.notifications} icon="bell" label={t('settings.notifications.title')} />
        <RowLink
          to={paths.language}
          icon="globe"
          label={t('settings.language.title')}
          value={t('language.name')}
        />
        <RowLink to={paths.about} icon="info" label={t('settings.about.title')} />
      </RowList>
    </SubScreen>
  )
}
