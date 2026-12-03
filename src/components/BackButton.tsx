import { useTranslation } from 'react-i18next'
import { useGoBack } from '../app/useGoBack'
import { Icon } from './icons/Icon'

/** Back to the previous screen; opened directly, to `fallback` (Home by default). */
export function BackButton({ fallback }: { fallback?: string }) {
  const { t } = useTranslation()
  const goBack = useGoBack(fallback)

  return (
    <button type="button" className="iconbtn" aria-label={t('nav.back')} onClick={goBack}>
      <Icon name="back" />
    </button>
  )
}
