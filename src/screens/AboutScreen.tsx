import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { paths } from '../app/paths'
import { GroupHeading, InfoRow, RowList } from '../components/screen/RowLink'
import { SubScreen } from '../components/screen/SubScreen'

/** Settings › About: the app's version and the licences of what it is made with. */
export function AboutScreen() {
  const { t } = useTranslation()
  // Set at build time (vite.config.ts): package.json's version and the commit it was built from.
  const version = __APP_BUILD__ ? `${__APP_VERSION__} · ${__APP_BUILD__}` : __APP_VERSION__
  const navigate = useNavigate()
  const taps = useRef<number[]>([])

  // Five taps on the version within 4 s open the December recording test (M8 task 1), a page
  // for the team that nobody else needs to find.
  function onVersionTap() {
    const now = Date.now()
    taps.current = [...taps.current.filter((t) => now - t < 4000), now]
    if (taps.current.length >= 5) {
      taps.current = []
      void navigate(paths.recordingTest)
    }
  }

  return (
    <SubScreen
      title={t('settings.about.title')}
      eyebrow={t('settings.title')}
      fallback={paths.settings}
    >
      <RowList>
        <InfoRow label={t('settings.about.version')}>
          <span className="num" onClick={onVersionTap}>
            {version}
          </span>
        </InfoRow>
      </RowList>
      <GroupHeading>{t('settings.about.licences')}</GroupHeading>
      <div className="card text-card">
        <p>{t('settings.about.maps')}</p>
        <p>{t('settings.about.towns')}</p>
        <p>{t('settings.about.fonts')}</p>
        <p>{t('settings.about.photos')}</p>
        <p>{t('settings.about.software')}</p>
      </div>
    </SubScreen>
  )
}
