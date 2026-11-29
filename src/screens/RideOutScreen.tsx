import { strings } from '../i18n/strings'
import { PlaceholderScreen } from './PlaceholderScreen'

export function RideOutScreen() {
  const t = strings.screens.rideOut
  return <PlaceholderScreen title={t.title} eyebrow={t.eyebrow} body={t.body} />
}
