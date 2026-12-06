import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import { createKinInvite, type KinErrorKey, type KinInvite } from '../../lib/api/kin'
import { useOnline } from '../../pwa/useOnline'
import { formatKinCode, kinInviteLink } from './kinCode'
import { KinMessage } from './KinMessage'
import { useLongDate } from './useLongDate'

/** The app's root address (…/roadkin/), which answers HTTP 200 on GitHub Pages. */
function appRoot(): string {
  return new URL(import.meta.env.BASE_URL, window.location.origin).href
}

/**
 * Home › Friends: make an invite and send it. The code is shown once (the database keeps only
 * its hash); the link carries it after #, and the code itself is there to type (an installed
 * iPhone app doesn't open links).
 */
export function KinInviteCard() {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const longDate = useLongDate()
  const [invite, setInvite] = useState<KinInvite | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<KinErrorKey | null>(null)

  async function create() {
    setBusy(true)
    setError(null)
    const result = await createKinInvite()
    setBusy(false)
    if (result.ok) setInvite(result.value)
    else setError(result.error)
  }

  const link = invite ? kinInviteLink(invite.code, appRoot()) : ''
  const code = invite ? formatKinCode(invite.code) : ''
  const canShare = typeof navigator.share === 'function'

  async function share() {
    try {
      await navigator.share({ text: t('kin.invite.shareText', { link, code }) })
    } catch {
      // Closed without sharing, or the phone refused: the code and Copy link are still there.
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      toast(t('kin.invite.copied'), { icon: 'copy' })
    } catch {
      toast(t('kin.invite.copyFailed'), { icon: 'alert' })
    }
  }

  return (
    <section className="card kin-card" aria-labelledby="kin-invite-title">
      <h2 id="kin-invite-title" className="h-m">
        {t('kin.invite.title')}
      </h2>
      {invite ? (
        <>
          <div className="kin-code">
            <span className="eyebrow">{t('kin.invite.codeLabel')}</span>
            <output className="kin-code__value" aria-label={t('kin.invite.codeLabel')}>
              {code}
            </output>
            <span className="kin-note">
              {t('kin.invite.expires', { date: longDate(invite.expiresAt) })}
            </span>
          </div>
          <p className="kin-note">{t('kin.invite.warning')}</p>
          {canShare ? (
            <button type="button" className="btn btn-primary" onClick={() => void share()}>
              <Icon name="share" />
              {t('kin.invite.share')}
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={() => void copy()}>
            <Icon name="copy" />
            {t('kin.invite.copy')}
          </button>
          <button
            type="button"
            className="link-btn"
            disabled={!online || busy}
            onClick={() => void create()}
          >
            {t('kin.invite.another')}
          </button>
        </>
      ) : (
        <>
          <p className="kin-note">{t('kin.invite.intro')}</p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!online || busy}
            aria-busy={busy}
            onClick={() => void create()}
          >
            <Icon name="plus" />
            {busy ? t('kin.invite.creating') : t('kin.invite.create')}
          </button>
        </>
      )}
      {!online ? <p className="kin-note">{t('kin.offline')}</p> : null}
      <KinMessage error={error} />
    </section>
  )
}
