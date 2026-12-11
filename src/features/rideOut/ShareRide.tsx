import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import type { RideOut } from '../../lib/api/rideOuts'
import { appRoot } from '../../lib/appRoot'
import { rideLink } from './pendingRide'
import { rideDateTime } from './rideText'
import './RideOut.css'

/**
 * Share on an `everyone` ride (RK-146): the phone's share sheet with the ride's link, or Copy link
 * where there is none. Whoever opens the link sees the ride without its meeting point; a
 * visitor who isn't signed in sees the link preview and signs in to ask.
 */
export function ShareRide({ ride }: { ride: RideOut }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const link = rideLink(ride.id, appRoot())
  const canShare = typeof navigator.share === 'function'

  async function share() {
    try {
      await navigator.share({
        text: t('rideOut.share.text', {
          destination: ride.destination,
          when: rideDateTime(ride.departsAt, t, i18n.language),
          link,
        }),
      })
    } catch {
      // Closed without sharing, or the phone refused: Copy link is still there.
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      toast(t('rideOut.share.copied'), { icon: 'copy' })
    } catch {
      toast(t('rideOut.share.copyFailed'), { icon: 'alert' })
    }
  }

  return (
    <section className="ride-section" aria-labelledby="ride-share-title">
      <h2 className="h-m" id="ride-share-title">
        {t('rideOut.share.title')}
      </h2>
      <p className="screen-note">{t('rideOut.share.note')}</p>
      {canShare ? (
        <button type="button" className="btn btn-primary" onClick={() => void share()}>
          <Icon name="share" />
          {t('rideOut.share.share')}
        </button>
      ) : null}
      <button type="button" className="btn btn-ghost" onClick={() => void copy()}>
        <Icon name="copy" />
        {t('rideOut.share.copy')}
      </button>
    </section>
  )
}
