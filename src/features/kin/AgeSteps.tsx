import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { deleteMyAccount } from '../../lib/api/account'
import { signOut } from '../../lib/api/auth'
import { confirmAge, type ProfileErrorKey } from '../../lib/api/profile'
import { useOnline } from '../../pwa/useOnline'
import { ProfileMessage } from '../profile/ProfileMessage'
import './AskOnce.css'

/**
 * The answers to "Are you 16 or older?" (D77), in Ask once and where the question is asked later
 * (AgeQuestion): yes is kept on the account; someone younger can delete the account or sign out.
 */
export function AgeSteps({
  young,
  onYoung,
  onConfirmed,
}: {
  young: boolean
  onYoung: (young: boolean) => void
  onConfirmed: () => void
}) {
  const { t } = useTranslation()
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ProfileErrorKey | null>(null)
  const [deleteArmed, setDeleteArmed] = useState(false)

  async function sayAge() {
    setBusy(true)
    setError(null)
    const result = await confirmAge()
    setBusy(false)
    if (!result.ok) return setError(result.error)
    onConfirmed()
  }

  async function deleteAll() {
    if (!deleteArmed) return setDeleteArmed(true)
    setBusy(true)
    const result = await deleteMyAccount()
    setBusy(false)
    if (!result.ok) setError(result.error === 'network' ? 'network' : 'unknown')
  }

  function turn(to: boolean) {
    setDeleteArmed(false)
    setError(null)
    onYoung(to)
  }

  if (!young) {
    return (
      <div className="ask-once__body">
        <div className="ask-once__answers">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !online}
            onClick={() => void sayAge()}
          >
            {t('kin.askOnce.ageYes')}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={() => turn(true)}
          >
            {t('kin.askOnce.ageNo')}
          </button>
        </div>
        <ProfileMessage error={error} />
      </div>
    )
  }
  return (
    <div className="ask-once__body">
      <button
        type="button"
        className={deleteArmed ? 'btn btn-danger' : 'btn btn-ghost'}
        disabled={busy || !online}
        aria-busy={busy}
        onClick={() => void deleteAll()}
      >
        {deleteArmed ? t('kin.askOnce.youngDeleteConfirm') : t('kin.askOnce.youngDelete')}
      </button>
      <button
        type="button"
        className="btn btn-ghost"
        disabled={busy}
        onClick={() => void signOut('local')}
      >
        {t('kin.askOnce.youngSignOut')}
      </button>
      <button type="button" className="link-btn" disabled={busy} onClick={() => turn(false)}>
        {t('kin.askOnce.youngBack')}
      </button>
      <ProfileMessage error={error} />
    </div>
  )
}
