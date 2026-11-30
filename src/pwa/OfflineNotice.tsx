import { useTranslation } from 'react-i18next'
import './OfflineNotice.css'

interface OfflineNoticeProps {
  offline: boolean
}

/**
 * A slim bar at the top while the phone is offline (the shell makes room for it, so it never
 * covers anything, the SOS pill included). The live region is always present, so screen readers hear the change.
 */
export function OfflineNotice({ offline }: OfflineNoticeProps) {
  const { t } = useTranslation()

  return (
    <div className="offline-bar" role="status">
      {offline ? (
        <>
          <span className="offline-bar__dot" aria-hidden="true" />
          {t('pwa.offline')}
        </>
      ) : null}
    </div>
  )
}
