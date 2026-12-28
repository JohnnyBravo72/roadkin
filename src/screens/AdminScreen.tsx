import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'
import type { NavDirectionState } from '../app/navDirection'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { RowLink, RowList } from '../components/screen/RowLink'
import { SubScreen } from '../components/screen/SubScreen'
import { AuditLog } from '../features/admin/AuditLog'
import { ChatExtrasSwitch } from '../features/admin/ChatExtrasSwitch'
import { GroupsSwitch } from '../features/admin/GroupsSwitch'
import { Moderation } from '../features/admin/Moderation'
import { PushCheck } from '../features/admin/PushCheck'
import { RecordSwitch } from '../features/admin/RecordSwitch'
import { SecondFactorGate } from '../features/admin/SecondFactorGate'
import { useStaffRole } from '../features/admin/useStaffRole'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import '../features/admin/Admin.css'

/**
 * The admin area (RK-190, D24): moderation for moderators and admins (RK-108); for admins, the
 * switch that opens groups and chat to everyone (D78) and the audit log. For anyone who isn't staff the address leads
 * Home, like any that doesn't exist. This only picks what to show: the database refuses everything
 * without a role and the second factor.
 */
export default function AdminScreen() {
  const { t } = useTranslation()
  const { status, user } = useAuth()
  const staff = useStaffRole(status === 'signedIn' ? (user?.id ?? null) : null)

  if (status === 'signedIn' && staff.status === 'ready' && staff.role === null) {
    return (
      <Navigate
        to={paths.home}
        replace
        state={{ navDirection: 'none' } satisfies NavDirectionState}
      />
    )
  }
  return (
    <SubScreen title={t('admin.title')} eyebrow="RoadKin" fallback={paths.settings}>
      {status === 'signedOut' ? <SignInFirst text={t('admin.signInFirst')} /> : null}
      {status === 'signedIn' && staff.status === 'loading' ? (
        <p className="screen-note" aria-busy="true">
          {t('admin.loading')}
        </p>
      ) : null}
      {status === 'signedIn' && staff.status === 'error' ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('admin.failed')}
        </p>
      ) : null}
      {status === 'signedIn' && user && staff.status === 'ready' ? (
        <SecondFactorGate>
          <PushCheck />
          <Moderation />
          {staff.role === 'admin' ? (
            <section className="admin-section" aria-labelledby="admin-content">
              <h2 className="h-m" id="admin-content">
                {t('admin.content.title')}
              </h2>
              <RowList>
                <RowLink to={paths.adminPartners} label={t('admin.partners.title')} />
                <RowLink to={paths.adminCategories} label={t('admin.categories.title')} />
                <RowLink to={paths.adminQuests} label={t('admin.quests.title')} />
                <RowLink to={paths.adminRoutes} label={t('admin.routes.title')} />
                <RowLink to={paths.adminBadges} label={t('admin.badges.title')} />
                <RowLink to={paths.adminOfficial} label={t('admin.official.title')} />
              </RowList>
            </section>
          ) : null}
          {staff.role === 'admin' ? <GroupsSwitch /> : null}
          {staff.role === 'admin' ? <ChatExtrasSwitch /> : null}
          {staff.role === 'admin' ? <RecordSwitch /> : null}
          {staff.role === 'admin' ? <AuditLog ownId={user.id} /> : null}
        </SecondFactorGate>
      ) : null}
    </SubScreen>
  )
}
