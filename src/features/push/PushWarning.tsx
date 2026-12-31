import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import { useOnline } from '../../pwa/useOnline'
import { turnPushOff, turnPushOn, usePushHealth } from './pushHealth'
import '../../screens/KinScreen.css'

/**
 * On Home when the rider turned notifications on here and they don't come (any more): a friend's SOS
 * would be missed. It stays until they work again or the rider chooses to keep them off.
 */
export function PushWarning({ riderId }: { riderId: string }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const health = usePushHealth()
  const [busy, setBusy] = useState(false)

  if (health !== 'lost' && health !== 'blocked') return null

  async function turnOn() {
    setBusy(true)
    const result = await turnPushOn(riderId, i18n.language)
    setBusy(false)
    if (result === 'on') toast(t('pushWarning.on'))
    if (result === 'failed') toast(t('settings.notifications.failed'), { icon: 'alert' })
  }

  return (
    <section className="card kin-card sos-nudge" aria-labelledby="push-warning">
      <h2 className="h-m sos-nudge__title" id="push-warning">
        <Icon name="alert" />
        {t('pushWarning.title')}
      </h2>
      <p className="kin-note">{t(`pushWarning.${health}`)}</p>
      {health === 'lost' ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !online}
          aria-busy={busy}
          onClick={() => void turnOn()}
        >
          {t('pushWarning.turnOn')}
        </button>
      ) : (
        <Link to={paths.notifications} className="btn btn-primary">
          {t('pushWarning.how')}
        </Link>
      )}
      <button
        type="button"
        className="btn btn-ghost"
        disabled={busy}
        onClick={() => void turnPushOff()}
      >
        {t('pushWarning.keepOff')}
      </button>
    </section>
  )
}
