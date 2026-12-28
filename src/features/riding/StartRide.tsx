import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { useToast } from '../../components/toast/toastContext'
import type { Riding } from '../../lib/api/riding'
import { useOnline } from '../../pwa/useOnline'
import { useRideIcon } from '../garage/mainBike'
import { KeptRides, RecordingCard } from '../recording/RecordingCard'
import { useRecording } from '../recording/recordingContext'
import { StartChoice } from '../recording/StartChoice'
import { rideTime } from '../rideOut/rideText'
import { SosNudge } from '../sos/SosNudge'
import './Riding.css'
import { useRiding } from './ridingContext'
import { ridingFor } from './ridingTimes'

/**
 * The Ride tab's big button (RK-123, D63): Start ride turns riding mode on; while it is on, a card
 * says until when, with End ride. For riders Record is open to (D93) Start ride asks: Record this
 * ride or Just ride (D69); while a ride is recorded, its card stands here.
 */
export function StartRide({ recordOpen }: { recordOpen: boolean }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const icon = useRideIcon()
  const { riding, start, end } = useRiding()
  const [busy, setBusy] = useState(false)
  const sheet = useSheet()
  const { recording } = useRecording()

  async function run(change: () => Promise<boolean>, done: 'started' | 'ended') {
    setBusy(true)
    const ok = await change()
    setBusy(false)
    toast(t(ok ? `riding.${done}` : 'riding.failed'), { icon: ok ? 'check' : 'alert' })
  }

  return (
    <section className="riding" aria-label={t('riding.title')}>
      {recording ? (
        <RecordingCard />
      ) : riding ? (
        <RidingCard
          riding={riding}
          disabled={busy || !online}
          onEnd={() => void run(end, 'ended')}
        />
      ) : (
        <>
          <button
            type="button"
            className="riding-start"
            disabled={busy || (!online && !recordOpen)}
            aria-busy={busy}
            onClick={() => {
              if (!recordOpen) return void run(start, 'started')
              sheet.open(<StartChoice onJustRide={() => void run(start, 'started')} />, {
                label: t('record.sheet.title'),
              })
            }}
          >
            <Icon name={icon} />
            {t('riding.start')}
          </button>
          <p className="screen-note riding__note">{t('riding.startNote')}</p>
        </>
      )}
      <KeptRides />
      {!online && !recording ? (
        <p className="screen-note riding__note">{t('riding.offline')}</p>
      ) : null}
      {/* A ride started with nobody to get the rider's SOS: one tap to choose (M6 task 6). */}
      {riding ? <SosNudge /> : null}
    </section>
  )
}

interface RidingCardProps {
  riding: Riding
  disabled: boolean
  onEnd: () => void
}

function RidingCard({ riding, disabled, onEnd }: RidingCardProps) {
  const { t, i18n } = useTranslation()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  const time = rideTime(riding.until, i18n.language)

  return (
    <div className="card riding-card">
      <p className="riding-card__state">
        <span className="riding-card__dot" aria-hidden="true" />
        {t('riding.on', { time })}
      </p>
      {riding.destination ? (
        <p className="riding-card__ride">
          {t('riding.rideOut', { destination: riding.destination })}
        </p>
      ) : null}
      <p className="riding-card__for">{t('riding.for', { time: ridingFor(riding.since, now) })}</p>
      <button type="button" className="btn btn-ghost" disabled={disabled} onClick={onEnd}>
        {t('riding.end')}
      </button>
    </div>
  )
}
