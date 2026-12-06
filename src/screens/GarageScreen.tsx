import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { SoonCard } from '../components/screen/SoonCard'
import { SubScreen } from '../components/screen/SubScreen'

/** Garage: the rider's bikes from M4. Profile and settings moved to Settings (M3). */
export function GarageScreen() {
  const { t } = useTranslation()

  return (
    <SubScreen title={t('screens.garage.title')} fallback={paths.home}>
      <SoonCard icon="moto" title={t('screens.garage.bikes')} text={t('screens.garage.text')} />
    </SubScreen>
  )
}
