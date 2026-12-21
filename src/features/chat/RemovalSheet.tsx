import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { useToast } from '../../components/toast/toastContext'
import {
  askMessageRemovalReview,
  myMessageRemovals,
  type ChatErrorKey,
  type MessageRemoval,
} from '../../lib/api/chat'
import { useOnline } from '../../pwa/useOnline'
import '../../screens/KinScreen.css'
import '../rideOut/RideOut.css'
import '../report/Report.css'

const MAX_NOTE = 500

type State =
  | { status: 'loading' }
  | { status: 'ready'; removal: MessageRemoval | null }
  | { status: 'error'; error: ChatErrorKey }

/**
 * For the writer of a message a moderator removed (task 12, part 3; RK-225): why, and Ask for a
 * review, once; then that it was asked, and how it was answered. Nobody else sees why.
 */
export function RemovalSheet({
  conversationId,
  messageId,
}: {
  conversationId: string
  messageId: number
}) {
  const { t } = useTranslation()
  const { close } = useSheet()
  const toast = useToast()
  const online = useOnline()
  const id = useId()
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<State>({ status: 'loading' })
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    void myMessageRemovals(conversationId).then((result) => {
      if (!current) return
      setState(
        result.ok
          ? {
              status: 'ready',
              removal: result.value.find((removal) => removal.messageId === messageId) ?? null,
            }
          : { status: 'error', error: result.error },
      )
    })
    return () => {
      current = false
    }
  }, [conversationId, messageId, attempt])

  async function send(removal: MessageRemoval) {
    setBusy(true)
    setProblem(null)
    const result = await askMessageRemovalReview(removal.id, note)
    setBusy(false)
    if (!result.ok) return setProblem(t(`chat.errors.${result.error}`))
    if (result.value === 'none') return setProblem(t('chat.removal.none'))
    close()
    toast(t(result.value === 'sent' ? 'chat.removal.sent' : 'chat.removal.asked'))
  }

  const removal = state.status === 'ready' ? state.removal : null

  return (
    <div className="wrap kin-sheet report-sheet">
      <h2 className="h-m">{t('chat.removal.title')}</h2>
      {state.status === 'loading' ? (
        <p className="kin-note" aria-busy="true">
          {t('chat.loadingMessages')}
        </p>
      ) : null}
      {state.status === 'error' ? (
        <>
          <p className="form-msg" role="alert">
            <Icon name="alert" />
            {t(`chat.errors.${state.error}`)}
          </p>
          <button type="button" className="btn btn-ghost" onClick={() => setAttempt((n) => n + 1)}>
            {t('chat.retry')}
          </button>
        </>
      ) : null}
      {state.status === 'ready' && !removal ? (
        <p className="kin-note">{t('chat.removal.none')}</p>
      ) : null}
      {removal ? (
        <>
          <p className="kin-note">{t('chat.removal.why', { reason: removal.reason })}</p>
          {removal.reviewAnswer === 'kept' ? (
            <p className="kin-note">{t('chat.removal.kept')}</p>
          ) : removal.reviewAskedAt ? (
            <p className="kin-note">{t('chat.removal.asked')}</p>
          ) : (
            <>
              <p className="kin-note">{t('chat.removal.askIntro')}</p>
              <label className="profile-label" htmlFor={id}>
                {t('chat.removal.note')}
              </label>
              <textarea
                id={id}
                className="ride-note"
                maxLength={MAX_NOTE}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
              {problem ? (
                <p className="form-msg" role="alert">
                  <Icon name="alert" />
                  {problem}
                </p>
              ) : null}
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !online}
                aria-busy={busy}
                onClick={() => void send(removal)}
              >
                {t('chat.removal.ask')}
              </button>
            </>
          )}
        </>
      ) : null}
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>
        {t('chat.removal.close')}
      </button>
    </div>
  )
}
