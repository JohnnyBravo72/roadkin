import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { RowLink, RowList } from '../components/screen/RowLink'
import { SubScreen } from '../components/screen/SubScreen'
import { useStaffRole } from '../features/admin/useStaffRole'
import { useAuth } from '../features/auth/authContext'
import { useRecordOpen } from '../features/recording/useRecordOpen'

/**
 * Settings (from Home), as in the team's Settings sketch: only the sections that work so far
 * (D39). Ride and recording only for riders who may record (D93).
 */
export function SettingsScreen() {
  const { t } = useTranslation()
  const { status, user } = useAuth()
  const recordOpen = useRecordOpen(status === 'signedIn' ? (user?.id ?? null) : null)
  const staff = useStaffRole(status === 'signedIn' ? (user?.id ?? null) : null)

  return (
    <SubScreen title={t('settings.title')} fallback={paths.home}>
      <RowList>
        <RowLink to={paths.account} icon="user" label={t('settings.account.title')} />
        <RowLink to={paths.privacy} icon="lock" label={t('settings.privacy.title')} />
        <RowLink to={paths.sos} icon="sos" label={t('settings.sos.title')} />
        {recordOpen ? (
          <RowLink
            to={paths.recordingSettings}
            icon="locate"
            label={t('settings.recording.title')}
          />
        ) : null}
        <RowLink to={paths.notifications} icon="bell" label={t('settings.notifications.title')} />
        <RowLink
          to={paths.language}
          icon="globe"
          label={t('settings.language.title')}
          value={t('language.name')}
        />
        <RowLink to={paths.support} icon="quiz" label={t('settings.help.title')} />
        <RowLink to={paths.about} icon="info" label={t('settings.about.title')} />
      </RowList>
      {staff.status === 'ready' && staff.role ? (
        <RowList>
          <RowLink to={paths.admin} icon="lock" label={t('admin.title')} />
        </RowList>
      ) : null}
    </SubScreen>
  )
}
