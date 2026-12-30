import type { ParseKeys } from 'i18next'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { paths } from '../../app/paths'
import { useGoBack } from '../../app/useGoBack'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import { useRecording } from '../recording/recordingContext'
import { amILastAdmin, deleteMyAccount, type DeleteAccountErrorKey } from '../../lib/api/account'
import { useOnline } from '../../pwa/useOnline'
import { setGuest } from '../auth/guest'
import { isConfirmWord } from './confirmWord'

/**
 * What deleting the account removes, the word to type (DELETE, DZĒST) and the red button. The
 * button works only once the word is typed and the phone is online. Afterwards the rider is
 * signed out on this device and lands on Sign in.
 */
export function DeleteAccountForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const { leave } = useRecording()
  const online = useOnline()
  const goBack = useGoBack(paths.account)
  const inputId = useId()
  const hintId = useId()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Exclude<DeleteAccountErrorKey, 'sessionEnded'> | null>(null)

  const [lastAdmin, setLastAdmin] = useState(false)
  useEffect(() => {
    let here = true
    void amILastAdmin().then((last) => {
      if (here) setLastAdmin(last)
    })
    return () => {
      here = false
    }
  }, [])

  const word = t('deleteAccount.word')
  const confirmed = isConfirmWord(typed, word)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!confirmed || !online || busy || lastAdmin) return
    setBusy(true)
    setError(null)
    // Rides not sent yet go with the account, but not when only the session has ended.
    const result = await leave(deleteMyAccount, (answer) => answer.ok)
    if (result.ok || result.error === 'sessionEnded') {
      // Either way this device is signed out now: Sign in, as after signing out.
      setGuest(false)
      if (result.ok) toast(t('deleteAccount.deleted'))
      else toast(t('deleteAccount.sessionEnded'), { icon: 'alert' })
      void navigate(paths.signIn, { replace: true })
      return
    }
    setBusy(false)
    setError(result.error)
  }

  return (
    <form className="delete-form" noValidate onSubmit={(event) => void submit(event)}>
      <div className="card delete-what">
        <p className="delete-what__intro">{t('deleteAccount.intro')}</p>
        <ul className="delete-what__list">
          <li>{t('deleteAccount.itemProfile')}</li>
          <li>{t('deleteAccount.itemPhoto')}</li>
          <li>{t('deleteAccount.itemBikes')}</li>
          <li>{t('deleteAccount.itemSignIn')}</li>
          <li>{t('deleteAccount.itemEverything')}</li>
        </ul>
        <p className="delete-what__final">{t('deleteAccount.final')}</p>
      </div>

      <div>
        <label htmlFor={inputId} className="delete-form__label">
          {t('deleteAccount.typeWord', { word })}
        </label>
        <div className="field delete-form__word">
          <input
            id={inputId}
            type="text"
            name="confirm-word"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            maxLength={40}
            aria-describedby={hintId}
            disabled={busy}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
        <p className="delete-form__note" id={hintId}>
          {t('deleteAccount.wordHint')}
        </p>
      </div>

      <div className="delete-form__actions">
        {lastAdmin ? (
          <p className="form-msg" role="status">
            <Icon name="info" />
            {t('deleteAccount.lastAdmin')}
          </p>
        ) : null}
        {error ? (
          <p className="form-msg" role="alert">
            <Icon name="alert" />
            {t(`deleteAccount.errors.${error}` as ParseKeys)}
          </p>
        ) : null}
        <button
          type="submit"
          className="btn btn-danger"
          disabled={!confirmed || !online || busy || lastAdmin}
          aria-busy={busy}
        >
          {busy ? t('deleteAccount.deleting') : t('deleteAccount.submit')}
        </button>
        {online ? null : <p className="delete-form__note">{t('deleteAccount.offline')}</p>}
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={goBack}>
          {t('deleteAccount.keep')}
        </button>
      </div>
    </form>
  )
}
