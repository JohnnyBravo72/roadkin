import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { GroupHeading, InfoRow, RowList } from '../components/screen/RowLink'
import { SubScreen } from '../components/screen/SubScreen'

/** Settings › About: the app's version and the licences of what it is made with. */
export function AboutScreen() {
  const { t } = useTranslation()
  // Set at build time (vite.config.ts): package.json's version and the commit it was built from.
  const version = __APP_BUILD__ ? `${__APP_VERSION__} · ${__APP_BUILD__}` : __APP_VERSION__

  return (
    <SubScreen
      title={t('settings.about.title')}
      eyebrow={t('settings.title')}
      fallback={paths.settings}
    >
      <RowList>
        <InfoRow label={t('settings.about.version')}>
          <span className="num">{version}</span>
        </InfoRow>
      </RowList>
      <GroupHeading>{t('settings.about.licences')}</GroupHeading>
      <div className="card text-card">
        <p>{t('settings.about.maps')}</p>
        <p>{t('settings.about.fonts')}</p>
        <p>{t('settings.about.photos')}</p>
        <p>{t('settings.about.software')}</p>
      </div>
    </SubScreen>
  )
}
