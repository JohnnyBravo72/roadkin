import { useTranslation } from 'react-i18next'
import { PlaceholderScreen } from './PlaceholderScreen'

export function QuestScreen() {
  const { t } = useTranslation()
  return (
    <PlaceholderScreen
      title={t('screens.quest.title')}
      eyebrow={t('screens.quest.eyebrow')}
      body={t('screens.quest.body')}
    />
  )
}
