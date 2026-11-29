import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { NavCard } from '../components/NavCard'
import { useToast } from '../components/toast/toastContext'
import { PlaceholderScreen } from './PlaceholderScreen'

export function HomeScreen() {
  const { t } = useTranslation()
  const toast = useToast()

  return (
    <PlaceholderScreen
      title={t('screens.home.title')}
      eyebrow={t('screens.home.eyebrow')}
      body={t('screens.home.body')}
      back={false}
    >
      <NavCard
        to={paths.weather}
        icon="sun"
        tone="sun"
        title={t('screens.home.weather')}
        hint={t('screens.home.weatherHint')}
      />
      <NavCard
        to={paths.garage}
        icon="helmet"
        title={t('screens.home.garage')}
        hint={t('screens.home.garageHint')}
      />
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => toast(t('screens.home.toastMessage'))}
      >
        {t('screens.home.toastButton')}
      </button>
    </PlaceholderScreen>
  )
}
