import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { SubScreen } from '../components/screen/SubScreen'
import '../features/points/Points.css'

/** The numbered rules in the language files (points.rules.terms.<n>). */
const TERMS = ['1', '2', '3', '4', '5', '6'] as const
const EARNING = ['quest', 'challenge', 'official', 'cap'] as const

/**
 * How points work (M10 task 3, D27; /progress/points): what earns them, what a level is, and the
 * rules (PROJECT_PLAN.md §6, the first version until the app's terms are final in M13). The rules
 * about rewards come when rewards do (R3).
 */
export function PointsRulesScreen() {
  const { t } = useTranslation()
  return (
    <SubScreen title={t('points.rules.title')} fallback={paths.progress}>
      <div className="points-rules">
        <p className="screen-text">{t('points.rules.intro')}</p>
        <section aria-labelledby="rules-earning">
          <h2 className="h-m" id="rules-earning">
            {t('points.rules.earningTitle')}
          </h2>
          <ul>
            {EARNING.map((key) => (
              <li key={key}>{t(`points.rules.earning.${key}`)}</li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="rules-levels">
          <h2 className="h-m" id="rules-levels">
            {t('points.rules.levelsTitle')}
          </h2>
          <p className="screen-text">{t('points.rules.levels')}</p>
        </section>
        <section aria-labelledby="rules-terms">
          <h2 className="h-m" id="rules-terms">
            {t('points.rules.termsTitle')}
          </h2>
          <ol>
            {TERMS.map((key) => (
              <li key={key}>{t(`points.rules.terms.${key}`)}</li>
            ))}
          </ol>
        </section>
      </div>
    </SubScreen>
  )
}
