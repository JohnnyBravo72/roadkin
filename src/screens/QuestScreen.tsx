import { strings } from '../i18n/strings'
import { PlaceholderScreen } from './PlaceholderScreen'

export function QuestScreen() {
  const t = strings.screens.quest
  return <PlaceholderScreen title={t.title} eyebrow={t.eyebrow} body={t.body} />
}
