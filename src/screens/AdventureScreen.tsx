import { strings } from '../i18n/strings'
import { PlaceholderScreen } from './PlaceholderScreen'

export function AdventureScreen() {
  const t = strings.screens.adventure
  return <PlaceholderScreen title={t.title} eyebrow={t.eyebrow} body={t.body} />
}
