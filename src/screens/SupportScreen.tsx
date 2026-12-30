import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { GroupHeading } from '../components/screen/RowLink'
import { SubScreen } from '../components/screen/SubScreen'
import { isInstalledApp, phoneType } from '../lib/device'
import { SUPPORT_EMAIL, supportMail } from '../lib/support'
import '../components/sos/Sos.css'
import './SupportScreen.css'

/** The questions in the language files (settings.help.q.<key>), in the order they are shown. */
const QUESTIONS = [
  'friends',
  'find',
  'position',
  'sos',
  'checkin',
  'later',
  'points',
  'push',
  'riding',
  'report',
  'copy',
  'delete',
] as const

/** OpenStreetMap's own page for telling its mappers what is wrong. */
const FIX_THE_MAP_URL = 'https://www.openstreetmap.org/fixthemap'

/**
 * Settings › Help and support (M13 task 4; RK-131, RK-132, RK-214): Call 112 first, then common
 * questions, and an email to the team. Open to everyone, signed in or not.
 */
export function SupportScreen() {
  const { t } = useTranslation()
  const version = __APP_BUILD__ ? `${__APP_VERSION__} · ${__APP_BUILD__}` : __APP_VERSION__
  const phone = t(isInstalledApp() ? 'settings.help.installed' : 'settings.help.inBrowser', {
    phone: phoneType() ?? t('settings.help.otherDevice'),
  })
  // Only these two are filled in: never who the rider is or where they are.
  const problem = t('settings.help.problemBody', { version, phone })

  return (
    <SubScreen
      title={t('settings.help.title')}
      eyebrow={t('settings.title')}
      fallback={paths.settings}
    >
      <div className="card support-emergency">
        <p>{t('settings.help.emergency')}</p>
        <a className="btn btn-sos" href="tel:112">
          <Icon name="sos" />
          {t('sos.call112')}
        </a>
      </div>
      <GroupHeading>{t('settings.help.faq')}</GroupHeading>
      <div className="card card--flush row-list">
        {QUESTIONS.map((key) => (
          <details key={key} className="faq">
            <summary>
              <span>{t(`settings.help.q.${key}.q`)}</span>
              <Icon name="next" />
            </summary>
            <p>{t(`settings.help.q.${key}.a`, { email: SUPPORT_EMAIL })}</p>
          </details>
        ))}
      </div>
      <GroupHeading>{t('settings.help.contact')}</GroupHeading>
      <div className="card card--flush row-list">
        <a className="support-row" href={supportMail(t('settings.help.subjectAsk'))}>
          <b>{t('settings.help.ask')}</b>
          <small>{t('settings.help.askNote', { email: SUPPORT_EMAIL })}</small>
        </a>
        <a className="support-row" href={supportMail(t('settings.help.subjectProblem'), problem)}>
          <b>{t('settings.help.problem')}</b>
          <small>{t('settings.help.problemNote', { email: SUPPORT_EMAIL })}</small>
        </a>
        <a className="support-row" href={FIX_THE_MAP_URL} target="_blank" rel="noopener noreferrer">
          <b>{t('settings.help.map')}</b>
          <small>{t('settings.help.mapHint')}</small>
        </a>
      </div>
    </SubScreen>
  )
}
