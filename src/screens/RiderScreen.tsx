import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useParams, useSearchParams } from 'react-router'
import { friendRidesPath, paths } from '../app/paths'
import { BackButton } from '../components/BackButton'
import { Icon } from '../components/icons/Icon'
import { RowLink, RowList } from '../components/screen/RowLink'
import { ReportButton } from '../features/report/ReportSheet'
import { reportRider } from '../lib/api/reports'
import { useSheet } from '../components/sheet/sheetContext'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { MessageButton } from '../features/chat/MessageButton'
import { BlockGroupsNote } from '../features/groups/BlockGroupsNote'
import { useGroupsABlockEnds } from '../features/groups/useGroups'
import { nextAnswer, type Answered } from '../features/live/answered'
import { useKinVersion } from '../features/live/liveContext'
import { KinMessage } from '../features/kin/KinMessage'
import { foundWithFrom } from '../features/kin/riderLink'
import { useLongDate } from '../features/kin/useLongDate'
import { Avatar } from '../features/profile/Avatar'
import { removeKin, type KinErrorKey } from '../lib/api/kin'
import {
  answerKinRequest,
  blockRider,
  riderProfile,
  sendKinRequest,
  unblockRider,
  withdrawKinRequest,
  type RiderCard,
} from '../lib/api/kinRequests'
import { friendRides } from '../lib/api/rideHistory'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useOnline } from '../pwa/useOnline'
import './KinScreen.css'

type CardState =
  | { status: 'loading' }
  | { status: 'ready'; rider: RiderCard | null }
  | { status: 'error'; error: KinErrorKey }

/**
 * Home › Friends › a rider (M3.3a): photo, name, @handle, motorcycle (as their privacy allows),
 * one action for where the rider stands with them, and Block at the end. A rider who isn't
 * available (a block, or out of reach) gets one plain line, whatever the reason.
 */
export function RiderScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()
  const { riderId = '' } = useParams()
  const { state } = useLocation()
  const [search] = useSearchParams()
  // How the rider was found: by their personal link or QR, or by their full @handle.
  const via = foundWithFrom(state) ?? search.get('via') ?? undefined

  return (
    <div className="wrap inner">
      <div className="first-row backbar">
        <BackButton fallback={paths.kin} />
      </div>
      {status === 'signedIn' ? (
        <RiderCardView riderId={riderId} via={via} />
      ) : status === 'signedOut' ? (
        <>
          <DocumentTitle title={t('kin.title')} />
          <SignInFirst text={t('kin.signInFirst')} />
        </>
      ) : null}
    </div>
  )
}

function DocumentTitle({ title }: { title: string }) {
  useDocumentTitle(title)
  return null
}

function RiderCardView({ riderId, via }: { riderId: string; via?: string }) {
  const { t } = useTranslation()
  const live = useKinVersion()
  const [attempt, setAttempt] = useState(0)
  const [answer, setAnswer] = useState<Answered<CardState> | null>(null)
  const state: CardState = answer?.state ?? { status: 'loading' }
  const reload = useCallback(() => setAttempt((n) => n + 1), [])

  useEffect(() => {
    let current = true
    void riderProfile(riderId, via).then((result) => {
      if (!current) return
      const state: CardState = result.ok
        ? { status: 'ready', rider: result.value }
        : { status: 'error', error: result.error }
      setAnswer((last) => nextAnswer(last, { question: `${riderId}#${via}#${attempt}`, state }))
    })
    return () => {
      current = false
    }
  }, [riderId, via, attempt, live])

  const name =
    state.status === 'ready' && state.rider
      ? (state.rider.displayName ?? t('kin.aRider'))
      : t('kin.title')
  useDocumentTitle(name)

  if (state.status === 'loading') {
    return (
      <p className="kin-note" aria-busy="true">
        {t('kin.rider.loading')}
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <div className="kin-card card">
        <KinMessage error={state.error === 'network' ? 'network' : 'unknown'} />
        <p className="kin-note">{t('kin.rider.loadFailed')}</p>
        <button type="button" className="btn btn-ghost" onClick={reload}>
          {t('kin.retry')}
        </button>
      </div>
    )
  }
  if (!state.rider) {
    return (
      <header className="kin-head">
        <h1 className="h-l">{t('kin.rider.unavailable')}</h1>
      </header>
    )
  }

  const rider = state.rider
  return (
    <>
      <header className="rider-head">
        <Avatar path={rider.avatarPath} size="l" />
        <div className="rider-head__text">
          <h1 className="h-l">{name}</h1>
          <span className="rider-head__handle">@{rider.handle}</span>
          {rider.bikeModel ? (
            <span className="kin-row__bike">
              <Icon name="moto" />
              {rider.bikeModel}
            </span>
          ) : null}
        </div>
      </header>
      <div className="kin-stack">
        <RiderAction rider={rider} name={name} via={via} onChanged={reload} />
        {rider.relationship === 'kin' ? <Rides riderId={rider.id} /> : null}
        {rider.relationship !== 'blocked' && rider.relationship !== 'self' ? (
          <BlockRow rider={rider} name={name} onBlocked={reload} />
        ) : null}
        {rider.relationship !== 'self' ? (
          <ReportButton
            label={t('report.rider', { name })}
            send={(reason, note) => reportRider(rider.id, reason, note, via)}
          />
        ) : null}
      </div>
    </>
  )
}

/** The way to a friend's rides, only when they show some (Privacy › My rides, RK-208). */
function Rides({ riderId }: { riderId: string }) {
  const { t } = useTranslation()
  const [some, setSome] = useState(false)
  useEffect(() => {
    let current = true
    void friendRides(riderId).then((result) => {
      if (current) setSome(result.ok && result.value.length > 0)
    })
    return () => {
      current = false
    }
  }, [riderId])
  if (!some) return null
  return (
    <RowList>
      <RowLink to={friendRidesPath(riderId)} icon="clock" label={t('rides.friend.title')} />
    </RowList>
  )
}

interface ActionProps {
  rider: RiderCard
  name: string
  via?: string
  onChanged: () => void
}

/** The one action for where the rider stands: Add friend, Withdraw, Accept / Decline… */
function RiderAction({ rider, name, via, onChanged }: ActionProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const longDate = useLongDate()
  const [busy, setBusy] = useState(false)
  const [armed, setArmed] = useState(false)
  const [error, setError] = useState<KinErrorKey | null>(null)
  const [note, setNote] = useState<string | null>(null)

  async function run<T>(
    action: () => Promise<{ ok: true; value: T } | { ok: false; error: KinErrorKey }>,
  ) {
    setBusy(true)
    setError(null)
    setNote(null)
    const result = await action()
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return null
    }
    return result.value
  }

  async function add() {
    const sent = await run(() => sendKinRequest(rider.id, via))
    if (!sent) return
    switch (sent.result) {
      case 'requested':
        toast(t('kin.rider.sent', { name }), { icon: 'send' })
        break
      case 'kin':
      case 'alreadyKin':
        toast(t('kin.accept.accepted', { name }), { icon: 'users' })
        break
      case 'alreadyRequested':
        setNote(t('kin.rider.alreadyRequested', { name }))
        break
      case 'wait':
        setNote(t('kin.rider.wait', { name, date: longDate(sent.askAgainAt) }))
        break
      case 'dailyLimit':
        setNote(t('kin.rider.dailyLimit'))
        break
      case 'unavailable':
        setNote(t('kin.rider.unavailableNow', { name }))
        break
    }
    onChanged()
  }

  async function answer(accept: boolean) {
    const result = await run(() => answerKinRequest(rider.id, accept))
    if (!result) return
    if (result === 'notPending') setNote(t('kin.requests.notPending'))
    else if (result === 'kin') toast(t('kin.accept.accepted', { name }), { icon: 'users' })
    else toast(t('kin.requests.declined', { name }))
    onChanged()
  }

  async function withdraw() {
    // Two taps, like Remove: withdrawing means not asking this rider again for 30 days
    // (decision P), which the first tap says.
    if (!armed) {
      setArmed(true)
      return
    }
    setArmed(false)
    if ((await run(() => withdrawKinRequest(rider.id))) === null) return
    toast(t('kin.requests.withdrawn', { name }))
    onChanged()
  }

  async function remove() {
    if (!armed) {
      setArmed(true)
      return
    }
    setArmed(false)
    if ((await run(() => removeKin(rider.id))) === null) return
    toast(t('kin.list.removed', { name }))
    onChanged()
  }

  async function unblock() {
    if ((await run(() => unblockRider(rider.id))) === null) return
    toast(t('kin.rider.unblocked', { name }))
    onChanged()
  }

  const disabled = !online || busy
  let body
  switch (rider.relationship) {
    case 'kin':
      body = (
        <>
          <p className="rider-status">
            <Icon name="users" />
            {t('kin.rider.friends')}
          </p>
          <MessageButton riderId={rider.id} />
          <button
            type="button"
            className={armed ? 'link-btn kin-row__remove is-armed' : 'link-btn kin-row__remove'}
            disabled={disabled}
            onClick={() => void remove()}
            onBlur={() => setArmed(false)}
          >
            {armed ? t('kin.rider.removeConfirm') : t('kin.rider.remove')}
          </button>
        </>
      )
      break
    case 'requested':
      body = (
        <>
          <p className="rider-status">
            <Icon name="send" />
            {t('kin.rider.requested')}
          </p>
          <p className="kin-note">
            {armed ? t('kin.rider.withdrawWait', { name }) : t('kin.rider.requestedNote')}
          </p>
          <button
            type="button"
            className={armed ? 'btn btn-ghost is-armed' : 'btn btn-ghost'}
            disabled={disabled}
            onClick={() => void withdraw()}
            onBlur={() => setArmed(false)}
          >
            {armed ? t('kin.rider.withdrawConfirm') : t('kin.rider.withdraw')}
          </button>
        </>
      )
      break
    case 'asksYou':
      body = (
        <>
          <p className="rider-status">{t('kin.rider.asksYou', { name })}</p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={disabled}
            onClick={() => void answer(true)}
          >
            <Icon name="users" />
            {t('kin.requests.accept')}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={disabled}
            onClick={() => void answer(false)}
          >
            {t('kin.requests.decline')}
          </button>
        </>
      )
      break
    case 'blocked':
      body = (
        <>
          <p className="kin-note">{t('kin.rider.blocked')}</p>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={disabled}
            onClick={() => void unblock()}
          >
            {t('kin.rider.unblock')}
          </button>
        </>
      )
      break
    case 'self':
      return null
    default:
      body = rider.canRequest ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={disabled}
          aria-busy={busy}
          onClick={() => void add()}
        >
          <Icon name="users" />
          {busy ? t('kin.rider.adding') : t('kin.rider.add')}
        </button>
      ) : (
        <p className="kin-note">{t('kin.rider.cantRequest')}</p>
      )
  }

  return (
    <section className="card kin-card" aria-live="polite">
      {body}
      {!online ? <p className="kin-note">{t('kin.offline')}</p> : null}
      {note ? <p className="kin-note">{note}</p> : null}
      <KinMessage error={error} />
    </section>
  )
}

/** Block, as a quiet row at the end: a sheet says what it does before anything happens. */
function BlockRow({
  rider,
  name,
  onBlocked,
}: {
  rider: RiderCard
  name: string
  onBlocked: () => void
}) {
  const { t } = useTranslation()
  const sheet = useSheet()
  const online = useOnline()

  return (
    <button
      type="button"
      className="link-btn rider-block"
      disabled={!online}
      onClick={() =>
        sheet.open(<BlockSheet rider={rider} name={name} onBlocked={onBlocked} />, {
          label: t('kin.rider.blockTitle', { name }),
        })
      }
    >
      {t('kin.rider.block')}
    </button>
  )
}

/**
 * The confirm step. It takes close from the sheet context itself, as SOS's does: a close captured
 * when the sheet was opened is the one from before it was open, and does nothing.
 */
function BlockSheet({
  rider,
  name,
  onBlocked,
}: {
  rider: RiderCard
  name: string
  onBlocked: () => void
}) {
  const { t } = useTranslation()
  const { close } = useSheet()
  const toast = useToast()
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<KinErrorKey | null>(null)
  // Which groups the block ends a place in, said before the rider confirms.
  const groups = useGroupsABlockEnds(rider.id).state

  async function block() {
    setBusy(true)
    setError(null)
    const result = await blockRider(rider.id)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    close()
    toast(t('kin.rider.blockedToast', { name }))
    onBlocked()
  }

  return (
    <div className="wrap kin-sheet">
      <h2 className="h-m">{t('kin.rider.blockTitle', { name })}</h2>
      <p className="kin-note">{t('kin.rider.blockText')}</p>
      <BlockGroupsNote state={groups} name={name} />
      <button
        type="button"
        className="btn btn-danger"
        disabled={!online || busy || groups.status === 'loading'}
        aria-busy={busy}
        onClick={() => void block()}
      >
        {busy ? t('kin.rider.blocking') : t('kin.rider.blockConfirm')}
      </button>
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>
        {t('kin.rider.cancel')}
      </button>
      <KinMessage error={error} />
    </div>
  )
}
