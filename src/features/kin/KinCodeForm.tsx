import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useOnline } from '../../pwa/useOnline'
import { isKinCodeShape, normalizeKinCode } from './kinCode'

/**
 * Home › Friends: type a code someone sent. A code of the wrong shape is caught here and never
 * sent (it would only use up one of the 10 tries an hour); the database checks the rest.
 */
export function KinCodeForm({ onCode }: { onCode: (code: string) => void }) {
  const { t } = useTranslation()
  const online = useOnline()
  const [value, setValue] = useState('')
  const [badShape, setBadShape] = useState(false)
  const errorId = useId()

  function submit(event: FormEvent) {
    event.preventDefault()
    const code = normalizeKinCode(value)
    if (!isKinCodeShape(code)) {
      setBadShape(true)
      return
    }
    setBadShape(false)
    setValue('')
    onCode(code)
  }

  return (
    <section className="card kin-card" aria-labelledby="kin-code-title">
      <h2 id="kin-code-title" className="h-m">
        {t('kin.code.title')}
      </h2>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field field--code">
          <Icon name="users" />
          <input
            type="text"
            name="kin-code"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={16}
            placeholder={t('kin.code.placeholder')}
            aria-label={t('kin.code.label')}
            aria-invalid={badShape}
            aria-describedby={badShape ? errorId : undefined}
            value={value}
            onChange={(event) => {
              setValue(event.target.value)
              setBadShape(false)
            }}
          />
        </label>
        {badShape ? (
          <p className="form-msg" role="alert" id={errorId}>
            <Icon name="alert" />
            {t('kin.code.badShape')}
          </p>
        ) : null}
        <button type="submit" className="btn btn-ghost" disabled={!online || value.trim() === ''}>
          {t('kin.code.submit')}
        </button>
      </form>
    </section>
  )
}
