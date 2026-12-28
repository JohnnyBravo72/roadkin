import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'

/** It didn't load: Try again. */
export function Failed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <>
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t('rides.failed')}
      </p>
      <button type="button" className="btn btn-ghost" onClick={onRetry}>
        {t('rides.retry')}
      </button>
    </>
  )
}

/** A span's name between two arrows: the one before, the one after. */
export function Steps({
  name,
  before,
  after,
  onStep,
}: {
  name: string
  before: boolean
  after: boolean
  onStep: (by: 1 | -1) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="span-steps">
      <button
        type="button"
        className="iconbtn"
        aria-label={t('goals.before')}
        disabled={!before}
        onClick={() => onStep(-1)}
      >
        <Icon name="back" />
      </button>
      <b aria-live="polite">{name}</b>
      <button
        type="button"
        className="iconbtn"
        aria-label={t('goals.after')}
        disabled={!after}
        onClick={() => onStep(1)}
      >
        <Icon name="next" />
      </button>
    </div>
  )
}
