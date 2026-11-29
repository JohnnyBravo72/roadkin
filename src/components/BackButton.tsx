import { useTranslation } from 'react-i18next'
import { useGoBack } from '../app/useGoBack'
import { Icon } from './icons/Icon'

export function BackButton() {
  const { t } = useTranslation()
  const goBack = useGoBack()

  return (
    <button type="button" className="iconbtn" aria-label={t('nav.back')} onClick={goBack}>
      <Icon name="back" />
    </button>
  )
}
