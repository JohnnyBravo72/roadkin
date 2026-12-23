import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'
import type { NavDirectionState } from '../../app/navDirection'
import { paths } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useAuth } from '../auth/authContext'
import { SignInFirst } from '../auth/SignInFirst'
import { SecondFactorGate } from './SecondFactorGate'
import { useStaffRole } from './useStaffRole'

/**
 * A page of the admin area (RK-190): for staff only (admins only with `adminOnly`), behind the code
 * (D24, D80). Others go Home, a moderator on an admin's page to the admin area. A convenience: the
 * database refuses everything without a role and the code.
 */
export function StaffOnly({
  adminOnly = false,
  children,
}: {
  adminOnly?: boolean
  children: ReactNode
}) {
  const { t } = useTranslation()
  const { status, user } = useAuth()
  const staff = useStaffRole(status === 'signedIn' ? (user?.id ?? null) : null)
  const none = { navDirection: 'none' } satisfies NavDirectionState

  if (status === 'signedOut') return <SignInFirst text={t('admin.signInFirst')} />
  if (status === 'signedIn' && staff.status === 'error') {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t('admin.failed')}
      </p>
    )
  }
  if (status !== 'signedIn' || staff.status !== 'ready') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('admin.loading')}
      </p>
    )
  }
  if (staff.role === null) return <Navigate to={paths.home} replace state={none} />
  if (adminOnly && staff.role !== 'admin') return <Navigate to={paths.admin} replace state={none} />
  return <SecondFactorGate>{children}</SecondFactorGate>
}
