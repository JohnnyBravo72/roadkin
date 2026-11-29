import { strings } from '../i18n/strings'
import { PlaceholderScreen } from './PlaceholderScreen'

export function WeatherScreen() {
  const t = strings.screens.weather
  return <PlaceholderScreen title={t.title} eyebrow={t.eyebrow} body={t.body} />
}
