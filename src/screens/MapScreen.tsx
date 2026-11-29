import { strings } from '../i18n/strings'
import { PlaceholderScreen } from './PlaceholderScreen'

export function MapScreen() {
  const t = strings.screens.map
  return <PlaceholderScreen title={t.title} eyebrow={t.eyebrow} body={t.body} />
}
