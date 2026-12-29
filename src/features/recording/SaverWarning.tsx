import { useTranslation } from 'react-i18next'

/**
 * Before a recording in the Android app: battery saver is on, and on this phone it stops GPS once
 * the screen is off. The rider can turn it off, or start anyway.
 */
export function SaverWarning({
  onTurnOff,
  onStart,
}: {
  onTurnOff: () => void
  onStart: () => void
}) {
  const { t } = useTranslation()
  return (
    <section className="card saver-warning" role="alert">
      <p>{t('record.saver.text')}</p>
      <button type="button" className="btn btn-primary" onClick={onTurnOff}>
        {t('record.saver.turnOff')}
      </button>
      <button type="button" className="btn btn-ghost" onClick={onStart}>
        {t('record.saver.start')}
      </button>
    </section>
  )
}
