import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { paths } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import { plusCode } from '../../lib/geo/plusCode'
import { mySos, requestHelp, type MySos, type SosCategory } from '../../lib/api/sos'
import { useOnline } from '../../pwa/useOnline'
import { useAuth } from '../auth/authContext'
import { useSosVersion } from '../live/liveContext'
import { SosStatus } from './SosStatus'
import type { SosPosition } from './useSosPosition'
import { activePicks, useSosPicks } from './useSosPicks'

/**
 * 3. Request help, in the SOS sheet (M6 task 6; D19, D77, the project owner's rules of 22 Dec
 * 2026): it names who will get it before sending (the friends picked who haven't said no), then
 * sends the place and what happened. Urgent: under Call 112, "Also alert my friends"; otherwise
 * "Ask my friends for help", never emergency wording. Once sent, how it stands and I'm OK. Guests
 * and riders without a network still have Call 112 and texting their contacts above and below.
 */
export function RequestHelp({
  category,
  someoneHurt,
  calm,
  position,
}: {
  category: SosCategory | null
  someoneHurt: boolean
  calm: boolean
  position: SosPosition | null
}) {
  const { t } = useTranslation()
  const { status } = useAuth()
  if (status !== 'signedIn') return <p className="sos-sheet__text">{t('sosSend.signInFirst')}</p>
  return <SignedIn category={category} someoneHurt={someoneHurt} calm={calm} position={position} />
}

function SignedIn({
  category,
  someoneHurt,
  calm,
  position,
}: {
  category: SosCategory | null
  someoneHurt: boolean
  calm: boolean
  position: SosPosition | null
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const online = useOnline()
  const live = useSosVersion()
  const { state: picks } = useSosPicks()
  const [attempt, setAttempt] = useState(0)
  const [sos, setSos] = useState<MySos | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const reload = useCallback(() => setAttempt((n) => n + 1), [])

  useEffect(() => {
    let current = true
    void mySos().then((result) => {
      if (current && result.ok) setSos(result.value)
    })
    return () => {
      current = false
    }
  }, [attempt, live])

  if (sos?.status === 'active') return <SosStatus sos={sos} onChanged={reload} />

  const count = picks.status === 'ready' ? activePicks(picks.picks).length : null

  async function send() {
    if (!category || !position) return
    setBusy(true)
    const result = await requestHelp({
      category,
      someoneHurt,
      lat: position.lat,
      lng: position.lng,
      accuracyM: position.accuracyM,
      plusCode: plusCode(position.lat, position.lng),
      // Urgent: every group switched on (D19); the contacts are written to once email is set up.
      toContacts: !calm,
    })
    setBusy(false)
    if (!result.ok) return toast(t(`kin.errors.${result.error}`), { icon: 'alert' })
    reload()
  }

  return (
    <div className="sos-send">
      {count === null ? null : count === 0 ? (
        <>
          <p className="sos-sheet__text">{t('sosSend.nobody')}</p>
          <button
            type="button"
            className="link-btn"
            // Replacing the sheet's own history entry closes it (SheetProvider).
            onClick={() => void navigate(paths.sosFriends, { replace: true })}
          >
            {t('sosNudge.choose')}
          </button>
        </>
      ) : (
        <p className="sos-sheet__text">{t('sosSend.goesTo', { count })}</p>
      )}
      {count ? (
        <>
          <button
            type="button"
            className={calm ? 'btn btn-primary' : 'btn btn-ghost sos-send__alert'}
            disabled={!category || !position || busy || !online}
            aria-busy={busy}
            onClick={() => void send()}
          >
            <Icon name="users" />
            {t(calm ? 'sosSend.ask' : 'sosSend.alert')}
          </button>
          {!category ? (
            <p className="sos-sheet__text">{t('sosSend.needWhat')}</p>
          ) : !position ? (
            <p className="sos-sheet__text">{t('sosSend.needPlace')}</p>
          ) : !online ? (
            <p className="sos-sheet__text">{t('sosSend.offline')}</p>
          ) : null}
        </>
      ) : null}
      {sos ? <SosStatus sos={sos} onChanged={reload} /> : null}
    </div>
  )
}
