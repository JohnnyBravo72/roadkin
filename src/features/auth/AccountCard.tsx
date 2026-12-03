import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { paths } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import { signOut, type SignOutScope } from '../../lib/api/auth'
import { useOnline } from '../../pwa/useOnline'
import { useAuth } from './authContext'
import { FormMessage } from './fields'
import type { FormErrorKey } from './validation'
import { setGuest } from './guest'
import './AccountCard.css'

/**
 * Garage: who is signed in, with Sign out (this device, works offline), Sign out on all
 * devices (needs a connection) and the way to Delete account; or, for a guest, the way to sign
 * in.
 */
export function AccountCard() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const online = useOnline()
  const { status, user } = useAuth()
  const [busy, setBusy] = useState<SignOutScope | null>(null)
  const [error, setError] = useState<FormErrorKey | null>(null)

  if (status !== 'signedIn') {
    return (
      <div className="card account">
        <p className="account__who">{t('auth.account.guest')}</p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void navigate(paths.signIn)}
        >
          {t('auth.account.signIn')}
        </button>
      </div>
    )
  }

  async function out(scope: SignOutScope) {
    setBusy(scope)
    setError(null)
    const result = await signOut(scope)
    setBusy(null)
    // This device is signed out even when the server couldn't be told; all devices needs it.
    if (!result.ok && scope === 'global') {
      setError(result.error)
      return
    }
    setGuest(false)
    toast(t(scope === 'global' ? 'auth.account.signedOutEverywhere' : 'auth.account.signedOut'))
    void navigate(paths.signIn, { replace: true })
  }

  return (
    <div className="card account">
      <p className="account__who">
        {user?.email
          ? t('auth.account.signedInAs', { email: user.email })
          : t('auth.account.signedIn')}
      </p>
      <button
        type="button"
        className="btn btn-ghost"
        disabled={busy !== null}
        aria-busy={busy === 'local'}
        onClick={() => void out('local')}
      >
        <Icon name="logout" />
        {t('auth.account.signOut')}
      </button>
      <button
        type="button"
        className="btn btn-ghost"
        disabled={!online || busy !== null}
        aria-busy={busy === 'global'}
        onClick={() => void out('global')}
      >
        {t('auth.account.signOutEverywhere')}
      </button>
      <p className="account__note">{t('auth.account.everywhereNote')}</p>
      <FormMessage error={error} />
      <Link to={paths.deleteAccount} className="btn btn-ghost account__delete">
        {t('auth.account.deleteAccount')}
      </Link>
    </div>
  )
}
