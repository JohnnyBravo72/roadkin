import { useTranslation } from 'react-i18next'
import { SoonCard } from '../components/screen/SoonCard'
import { TabScreen } from '../components/screen/TabScreen'

/** Apex tab: Top lists and Find (partners), laid out as in the sketch until they ship (M11). */
export function ApexScreen() {
  const { t } = useTranslation()

  return (
    <TabScreen title={t('screens.apex.title')} intro={t('screens.apex.intro')}>
      <SoonCard
        icon="trophy"
        title={t('screens.apex.top')}
        text={t('screens.apex.topText')}
        parts={[t('screens.apex.routes'), t('screens.apex.bikers'), t('screens.apex.quests')]}
      />
      <SoonCard icon="search" title={t('screens.apex.find')} text={t('screens.apex.findText')} />
    </TabScreen>
  )
}
