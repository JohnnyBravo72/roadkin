import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { WEB_ROOT } from '../lib/nativeApp'
import { isNewer } from './isNewer'
import { useUpdatePromptHeld } from './updateHold'
import { watchForUpdates } from './watchForUpdates'
import './UpdatePrompt.css'

/**
 * The Android app can't renew itself the way the web app does: it only learns that a newer app file
 * is out, from public/android-app.json on the web address (raised when testers get a new file), and
 * says so. Looks when it opens, when it comes to the front and every hour; never during a ride.
 */
export function AppUpdateNotice() {
  const { t } = useTranslation()
  const held = useUpdatePromptHeld()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const look = async () => {
      const answer = await fetch(`${WEB_ROOT}android-app.json`, { cache: 'no-store' })
      const { version } = (await answer.json()) as { version: string }
      if (isNewer(version, __APP_VERSION__)) setOpen(true)
    }
    // Without a network, or an answer, the next occasion does.
    look().catch(() => {})
    return watchForUpdates({ update: look, installing: null })
  }, [])

  if (!open || held) return null
  return (
    <div className="card update-prompt" role="region" aria-label={t('pwa.updateLabel')}>
      <p className="update-prompt__text">{t('pwa.appUpdate')}</p>
      <div className="update-prompt__actions">
        <button type="button" className="btn btn-ghost btn-sm hit" onClick={() => setOpen(false)}>
          {t('pwa.later')}
        </button>
      </div>
    </div>
  )
}
