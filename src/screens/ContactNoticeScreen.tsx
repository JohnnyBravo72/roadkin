import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTextsIn } from '../i18n/useTextsIn'
import { openedContactLink } from '../features/contacts/contactLink'
import { contactNotice, optOutAsContact, takeBackOptOut } from '../lib/api/contacts'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import './SignInScreen.css'

type PageState =
  | { status: 'loading' | 'gone' | 'failed' }
  /** asked: they are a contact. done: they opted out. back: they took that back. */
  | { status: 'asked' | 'done' | 'back'; name: string }

/**
 * The page behind the link in the text to an emergency contact (D76). For someone who may never
 * have heard of RoadKin: who added them, what it means, and one button to say no. No account, no
 * tab bar, and nothing about the rider but the name. In the language the rider picked for them,
 * without changing the app's own.
 */
export function ContactNoticeScreen() {
  const { t: appT, i18n } = useTranslation()
  const [link] = useState(openedContactLink)
  const textsIn = useTextsIn(link?.language ? [link.language] : [])
  const t = link?.language ? textsIn(link.language) : appT
  const language = link?.language ?? i18n.language
  const token = link?.token ?? null
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [state, setState] = useState<PageState>({ status: token ? 'loading' : 'gone' })
  useDocumentTitle(t('contacts.page.title'))

  useEffect(() => {
    if (!token) return
    let current = true
    void contactNotice(token).then((result) => {
      if (!current) return
      if (!result.ok) return setState({ status: 'failed' })
      if (!result.value) return setState({ status: 'gone' })
      const name = result.value.riderName ?? t('kin.aRider')
      setState({ status: result.value.optedOut ? 'done' : 'asked', name })
    })
    return () => {
      current = false
    }
    // The page's language is set by the link, once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, attempt])

  async function run(change: () => Promise<boolean>, next: PageState) {
    setBusy(true)
    setFailed(false)
    const ok = await change()
    setBusy(false)
    if (ok) setState(next)
    else setFailed(true)
  }

  return (
    <div className="wrap signin" lang={language}>
      <div className="signin__hero" aria-live="polite" aria-busy={state.status === 'loading'}>
        <span className="eyebrow">RoadKin</span>
        {state.status === 'loading' ? <p>{t('contacts.page.loading')}</p> : null}
        {state.status === 'failed' ? (
          <>
            <h1 className="h-l">{t('contacts.page.title')}</h1>
            <p role="alert">{t('contacts.page.failed')}</p>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setState({ status: 'loading' })
                setAttempt((n) => n + 1)
              }}
            >
              {t('contacts.page.retry')}
            </button>
          </>
        ) : null}
        {state.status === 'gone' ? (
          <>
            <h1 className="h-l">{t('contacts.page.goneTitle')}</h1>
            <p>{t('contacts.page.goneText')}</p>
          </>
        ) : null}
        {state.status === 'asked' && token ? (
          <>
            <h1 className="h-l">{t('contacts.page.title')}</h1>
            <p>{t('contacts.page.text', { name: state.name })}</p>
            <p>{t('contacts.page.privacy', { name: state.name })}</p>
            <p>{t('contacts.page.ok')}</p>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              aria-busy={busy}
              onClick={() =>
                void run(() => optOutAsContact(token), { status: 'done', name: state.name })
              }
            >
              {t('contacts.page.optOut')}
            </button>
          </>
        ) : null}
        {state.status === 'done' && token ? (
          <>
            <h1 className="h-l">{t('contacts.page.doneTitle')}</h1>
            <p>{t('contacts.page.doneText', { name: state.name })}</p>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              aria-busy={busy}
              onClick={() =>
                void run(() => takeBackOptOut(token), { status: 'back', name: state.name })
              }
            >
              {t('contacts.page.mistake')}
            </button>
          </>
        ) : null}
        {state.status === 'back' ? (
          <>
            <h1 className="h-l">{t('contacts.page.backTitle')}</h1>
            <p>{t('contacts.page.backText', { name: state.name })}</p>
          </>
        ) : null}
        {failed ? <p role="alert">{t('contacts.page.failed')}</p> : null}
      </div>
    </div>
  )
}
