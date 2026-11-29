import { useTranslation } from 'react-i18next'
import { PlaceholderScreen } from './PlaceholderScreen'

export function AdventureScreen() {
  const { t } = useTranslation()
  return (
    <PlaceholderScreen
      title={t('screens.adventure.title')}
      eyebrow={t('screens.adventure.eyebrow')}
      body={t('screens.adventure.body')}
    />
  )
}
