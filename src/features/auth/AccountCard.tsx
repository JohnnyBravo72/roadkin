import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { paths } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { useToast } from '../../components/toast/toastContext'
import { signOut, type SignOutScope } from '../../lib/api/auth'
import { useOnline } from '../../pwa/useOnline'
import { useRecording } from '../recording/recordingContext'
import { useAuth } from './authContext'
import { FormMessage } from './fields'
import type { FormErrorKey } from './validation'
import { setGuest } from './guest'
import './AccountCard.css'

/**
 * Settings › Account and profile: Sign out (this device, works offline) and Sign out on all
 * devices (needs a connection); or, for a guest, the way to sign in.
 */
export function AccountCard() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const online = useOnline()
  const { status } = useAuth()
  const sheet = useSheet()
  const { sendUnsent, leave } = useRecording()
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

  /** Rides not sent yet are sent first; what can't be is deleted only if the rider says so. */
  async function ask(scope: SignOutScope) {
    setBusy(scope)
    setError(null)
    const unsent = await sendUnsent()
    if (!unsent) return out(scope)
    setBusy(null)
    sheet.open(<UnsentRides count={unsent} onDelete={() => void out(scope)} />, {
      label: t('auth.account.unsent.title'),
    })
  }

  async function out(scope: SignOutScope) {
    setBusy(scope)
    setError(null)
    // As below: only "all devices" can fail.
    const result = await leave(
      () => signOut(scope),
      (answer) => answer.ok || scope === 'local',
    )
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
      <button
        type="button"
        className="btn btn-ghost"
        disabled={busy !== null}
        aria-busy={busy === 'local'}
        onClick={() => void ask('local')}
      >
        <Icon name="logout" />
        {t('auth.account.signOut')}
      </button>
      <button
        type="button"
        className="btn btn-ghost"
        disabled={!online || busy !== null}
        aria-busy={busy === 'global'}
        onClick={() => void ask('global')}
      >
        {t('auth.account.signOutEverywhere')}
      </button>
      <p className="account__note">{t('auth.account.everywhereNote')}</p>
      <FormMessage error={error} />
    </div>
  )
}

function UnsentRides({ count, onDelete }: { count: number; onDelete: () => void }) {
  const { t } = useTranslation()
  const sheet = useSheet()
  return (
    <div className="wrap account-unsent">
      <h2 className="h-m">{t('auth.account.unsent.title')}</h2>
      <p>{t('auth.account.unsent.text', { count })}</p>
      <button type="button" className="btn btn-primary" onClick={sheet.close}>
        {t('auth.account.unsent.stay')}
      </button>
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => {
          sheet.close()
          onDelete()
        }}
      >
        {t('auth.account.unsent.delete')}
      </button>
    </div>
  )
}
