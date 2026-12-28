import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { RiderRow } from '../features/kin/RiderRow'
import { useInboxVersion, useKinVersion } from '../features/live/liveContext'
import type { KinErrorKey } from '../lib/api/kin'
import {
  addSosFriend,
  mySosRiders,
  optOutOfSos,
  undoSosOptOut,
  type SosRider,
} from '../lib/api/sos'
import { useOnline } from '../pwa/useOnline'
import './KinScreen.css'

/** As many as Who gets my SOS allows (add_sos_friend). */
const MAX_PICKS = 20

type State =
  | { status: 'loading' }
  | { status: 'ready'; riders: SosRider[] }
  | { status: 'error'; error: KinErrorKey }

/**
 * Settings › SOS and emergency › Riders who may alert you (M6 task 6; the project owner's rule 2
 * of 22 Dec 2026): the riders who picked the signed-in one for their SOS. Saying no tells the
 * rider; it can be taken back. Never across a block. Each one not picked back can be, with one tap
 * (D82): "Also pick A to get my SOS", as in Who gets my SOS. Nothing happens by itself.
 */
export function SosRidersScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()

  return (
    <SubScreen title={t('sosRiders.title')} eyebrow={t('settings.sos.title')} fallback={paths.sos}>
      {status === 'signedIn' ? (
        <SosRiders />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('settings.sos.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}

function SosRiders() {
  const { t } = useTranslation()
  const kin = useKinVersion()
  const inbox = useInboxVersion()
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<State>({ status: 'loading' })
  const reload = useCallback(() => setAttempt((n) => n + 1), [])

  useEffect(() => {
    let current = true
    void mySosRiders().then((result) => {
      if (!current) return
      setState((last) =>
        result.ok
          ? { status: 'ready', riders: result.value }
          : last.status === 'ready'
            ? last
            : { status: 'error', error: result.error },
      )
    })
    return () => {
      current = false
    }
  }, [attempt, kin, inbox])

  if (state.status === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('sosFriends.loading')}
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <>
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('sosFriends.failed')}
        </p>
        <button type="button" className="btn btn-ghost" onClick={reload}>
          {t('sosFriends.retry')}
        </button>
      </>
    )
  }

  return (
    <>
      <p className="screen-note">{t('sosRiders.intro')}</p>
      {state.riders.length === 0 ? (
        <p className="screen-text">{t('sosRiders.none')}</p>
      ) : (
        <ul className="kin-list__items">
          {state.riders.map((rider) => (
            <RiderRow
              key={rider.riderId}
              rider={{
                id: rider.riderId,
                displayName: rider.displayName,
                avatarPath: rider.avatarPath,
              }}
              detail={<Detail rider={rider} />}
            >
              {rider.myPick === 'none' ? <PickBack rider={rider} onDone={reload} /> : null}
              <Answer rider={rider} onDone={reload} />
            </RiderRow>
          ))}
        </ul>
      )}
    </>
  )
}

/** Say no (a second tap), or take a no back. */
function Answer({ rider, onDone }: { rider: SosRider; onDone: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const name = rider.displayName ?? t('kin.aRider')

  async function run() {
    if (!rider.optedOut && !armed) return setArmed(true)
    setBusy(true)
    const result = rider.optedOut
      ? await undoSosOptOut(rider.riderId)
      : await optOutOfSos(rider.riderId)
    setBusy(false)
    setArmed(false)
    if (!result.ok) return toast(t(`kin.errors.${result.error}`), { icon: 'alert' })
    toast(t(rider.optedOut ? 'sosRiders.backOn' : 'sosRiders.toldNo', { name }), { icon: 'check' })
    onDone()
  }

  const label = rider.optedOut
    ? t('sosRiders.takeBack')
    : armed
      ? t('sosRiders.sayNoConfirm')
      : t('sosRiders.sayNo')
  return (
    <button
      type="button"
      className={armed ? 'btn btn-ghost is-armed' : 'btn btn-ghost'}
      disabled={busy || !online}
      aria-label={armed ? undefined : `${label}: ${name}`}
      onClick={() => void run()}
      onBlur={() => setArmed(false)}
    >
      {label}
    </button>
  )
}

/** Whether I get their SOS, and whether they get mine (D82). */
function Detail({ rider }: { rider: SosRider }) {
  const { t } = useTranslation()
  const name = rider.displayName ?? t('kin.aRider')
  const theirs = rider.optedOut ? t('sosRiders.saidNo') : t('sosRiders.gets')
  if (rider.myPick === 'picked') return <>{`${theirs} · ${t('sosRiders.picked', { name })}`}</>
  if (rider.myPick === 'saidNo') return <>{`${theirs} · ${t('sosRiders.theySaidNo', { name })}`}</>
  return <>{theirs}</>
}

/** One tap picks them for my SOS, as in Who gets my SOS: they are told and can say no (D82). */
function PickBack({ rider, onDone }: { rider: SosRider; onDone: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const name = rider.displayName ?? t('kin.aRider')

  async function pick() {
    setBusy(true)
    const result = await addSosFriend(rider.riderId)
    setBusy(false)
    if (!result.ok) return toast(t(`kin.errors.${result.error}`), { icon: 'alert' })
    const icon = result.value === 'added' || result.value === 'already' ? 'check' : 'info'
    if (result.value === 'limit') toast(t('sosFriends.limit', { count: MAX_PICKS }), { icon })
    else if (result.value === 'optedOut') toast(t('sosFriends.optedOut', { name }), { icon })
    else if (result.value === 'notFound') toast(t('sosFriends.notFound', { name }), { icon })
    else toast(t('sosFriends.added', { name }), { icon })
    onDone()
  }

  return (
    <button
      type="button"
      className="btn btn-ghost"
      disabled={busy || !online}
      onClick={() => void pick()}
    >
      {t('sosRiders.pickBack', { name })}
    </button>
  )
}
