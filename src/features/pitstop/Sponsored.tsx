import { useTranslation } from 'react-i18next'

/** "Sponsored" beside a partner's name, wherever riders see it listed or open it (D88). */
export function Sponsored({ partner }: { partner: { sponsored: boolean } }) {
  const { t } = useTranslation()
  return partner.sponsored ? (
    <span className="status-pill pitstop-sponsored">{t('pitstop.partner.sponsored')}</span>
  ) : null
}
