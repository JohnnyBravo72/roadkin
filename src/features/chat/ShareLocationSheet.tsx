import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { sendPin } from '../../lib/api/chat'
import { useOnline } from '../../pwa/useOnline'
import { PointMap } from '../map/PointMap'
import '../../screens/KinScreen.css'
import './Chat.css'

/** Beyond this, the preview says the place is rough. */
const ROUGH_M = 100
/** Beyond this, the database refuses it (chat.pin_vague). */
const VAGUE_M = 5000

type Reading = { lat: number; lng: number; accuracy: number }
type State =
  | { step: 'ask' }
  | { step: 'finding' }
  | { step: 'preview'; at: Reading }
  | { step: 'problem'; key: 'denied' | 'failed' | 'vague' }

/**
 * Share my location (M9b task 2, D83): one reading of the phone's position, taken only on the
 * rider's tap, shown on a map before it is sent; the friend sees it for 3 hours. Nothing is read
 * or sent until the rider taps, and nothing follows them afterwards. In a group (task 5) a warning
 * comes first: everyone in it sees the place, also riders the rider doesn't know.
 */
export function ShareLocationSheet({
  conversationId,
  name,
  group = false,
  onSent,
}: {
  conversationId: string
  /** The friend's name, or the group's. */
  name: string
  group?: boolean
  onSent: () => void
}) {
  const { t } = useTranslation()
  const sheet = useSheet()
  const online = useOnline()
  const [state, setState] = useState<State>({ step: 'ask' })
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  // In a group, Send asks once more: everyone in it will see the place.
  const [sure, setSure] = useState(!group)

  function find() {
    if (!('geolocation' in navigator)) return setState({ step: 'problem', key: 'failed' })
    setState({ step: 'finding' })
    setProblem(null)
    if (group) setSure(false)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const at = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: Math.max(1, Math.ceil(position.coords.accuracy)),
        }
        setState(
          at.accuracy > VAGUE_M ? { step: 'problem', key: 'vague' } : { step: 'preview', at },
        )
      },
      (error) =>
        setState({
          step: 'problem',
          key: error.code === error.PERMISSION_DENIED ? 'denied' : 'failed',
        }),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    )
  }

  async function send(at: Reading) {
    setBusy(true)
    setProblem(null)
    const result = await sendPin(conversationId, at)
    setBusy(false)
    if (!result.ok) return setProblem(t(`chat.errors.${result.error}`))
    sheet.close()
    onSent()
  }

  return (
    <div className="wrap kin-sheet chat-sheet">
      <h2 className="h-m">{t('chat.pin.shareTitle')}</h2>
      <p className="screen-text">{t(group ? 'chat.pin.groupIntro' : 'chat.pin.intro', { name })}</p>
      {group ? (
        <p className="form-msg chat-warning">
          <Icon name="alert" />
          {t('chat.pin.groupWarning')}
        </p>
      ) : null}
      {state.step === 'ask' ? (
        <button type="button" className="btn btn-primary" onClick={find}>
          <Icon name="locate" />
          {t('chat.pin.find')}
        </button>
      ) : state.step === 'finding' ? (
        <p className="screen-note" aria-busy="true">
          {t('chat.pin.finding')}
        </p>
      ) : state.step === 'problem' ? (
        <>
          <p className="form-msg" role="alert">
            <Icon name="alert" />
            {t(`chat.pin.problems.${state.key}`)}
          </p>
          <button type="button" className="btn btn-ghost" onClick={find}>
            {t('chat.pin.again')}
          </button>
        </>
      ) : (
        <>
          <PointMap point={[state.at.lng, state.at.lat]} label={t('chat.pin.preview')} />
          <p className="screen-note">
            {state.at.accuracy > ROUGH_M
              ? t('chat.pin.rough', { count: state.at.accuracy })
              : t('chat.pin.within', { count: state.at.accuracy })}
          </p>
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
            onClick={() => (sure ? void send(state.at) : setSure(true))}
          >
            <Icon name="send" />
            {group
              ? t(sure ? 'chat.pin.groupSure' : 'chat.pin.groupSend', { name })
              : t('chat.pin.send')}
          </button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={find}>
            {t('chat.pin.again')}
          </button>
        </>
      )}
      <button type="button" className="btn btn-ghost" onClick={() => sheet.close()}>
        {t('chat.pin.cancel')}
      </button>
    </div>
  )
}
