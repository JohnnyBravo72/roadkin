import { useTranslation } from 'react-i18next'
import './UpdatePrompt.css'

interface UpdatePromptProps {
  open: boolean
  onReload: () => void
  onLater: () => void
}

/** "A new version is ready" card above the tab bar. Nothing reloads until the rider taps Reload. */
export function UpdatePrompt({ open, onReload, onLater }: UpdatePromptProps) {
  const { t } = useTranslation()
  if (!open) return null

  return (
    <div className="card update-prompt" role="region" aria-label={t('pwa.updateLabel')}>
      <p className="update-prompt__text">{t('pwa.updateReady')}</p>
      <div className="update-prompt__actions">
        <button type="button" className="btn btn-ghost btn-sm hit" onClick={onLater}>
          {t('pwa.later')}
        </button>
        <button type="button" className="btn btn-primary btn-sm hit" onClick={onReload}>
          {t('pwa.reload')}
        </button>
      </div>
    </div>
  )
}
