import { paths } from '../app/paths'
import { NavCard } from '../components/NavCard'
import { useToast } from '../components/toast/toastContext'
import { strings } from '../i18n/strings'
import { PlaceholderScreen } from './PlaceholderScreen'

export function HomeScreen() {
  const toast = useToast()
  const t = strings.screens.home

  return (
    <PlaceholderScreen title={t.title} eyebrow={t.eyebrow} body={t.body} back={false}>
      <NavCard to={paths.weather} icon="sun" tone="sun" title={t.weather} hint={t.weatherHint} />
      <NavCard to={paths.garage} icon="helmet" title={t.garage} hint={t.garageHint} />
      <button type="button" className="btn btn-ghost" onClick={() => toast(t.toastMessage)}>
        {t.toastButton}
      </button>
    </PlaceholderScreen>
  )
}
