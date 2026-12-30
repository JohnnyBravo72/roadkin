import type { ParseKeys } from 'i18next'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { NAME_MAX_LENGTH } from '../profile/profileFields'
import type { FormErrorKey } from './validation'

/** The sign-in fields (prototype .field) and the message line under a form. */

interface FieldProps {
  value: string
  onChange: (value: string) => void
}

export function EmailField({ value, onChange }: FieldProps) {
  const { t } = useTranslation()
  return (
    <label className="field">
      <Icon name="helmet" />
      <input
        type="email"
        name="email"
        autoComplete="email"
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        placeholder={t('auth.email')}
        aria-label={t('auth.email')}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}

/** The name other riders see, asked when an account is made. */
export function NameField({ value, onChange }: FieldProps) {
  const { t } = useTranslation()
  const hint = useId()
  return (
    <>
      <label className="field">
        <Icon name="user" />
        <input
          type="text"
          name="name"
          autoComplete="name"
          autoCapitalize="words"
          maxLength={NAME_MAX_LENGTH}
          placeholder={t('auth.name')}
          aria-label={t('auth.name')}
          aria-describedby={hint}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
      <p className="signin__hint" id={hint}>
        {t('auth.nameHint')}
      </p>
    </>
  )
}

export function PasswordField({
  value,
  onChange,
  isNew = false,
}: FieldProps & {
  /** A new password (sign-up, reset): the browser offers to generate and save one. */
  isNew?: boolean
}) {
  const { t } = useTranslation()
  const [shown, setShown] = useState(false)
  const id = useId()
  const label = isNew ? t('auth.newPassword') : t('auth.password')
  return (
    <div className="field">
      <Icon name="lock" />
      <input
        id={id}
        type={shown ? 'text' : 'password'}
        name={isNew ? 'new-password' : 'password'}
        autoComplete={isNew ? 'new-password' : 'current-password'}
        // The whole rule is too long for the field on a phone.
        placeholder={isNew ? t('auth.newPasswordShort') : label}
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        className="field__peek hit"
        aria-controls={id}
        aria-label={shown ? t('auth.hidePassword') : t('auth.showPassword')}
        onClick={() => setShown((s) => !s)}
      >
        {shown ? t('auth.hide') : t('auth.show')}
      </button>
    </div>
  )
}

export function CodeField({ value, onChange }: FieldProps) {
  const { t } = useTranslation()
  return (
    <label className="field field--code">
      <Icon name="lock" />
      <input
        type="text"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={10}
        placeholder={t('auth.code')}
        aria-label={t('auth.code')}
        value={value}
        // Digits only: pasted codes often bring spaces.
        onChange={(event) => onChange(event.target.value.replace(/\D/g, ''))}
      />
    </label>
  )
}

/** An error (role alert) or a confirmation (role status) under a form. */
export function FormMessage({ error, ok }: { error?: FormErrorKey | null; ok?: string | null }) {
  const { t } = useTranslation()
  if (error) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t(`auth.errors.${error}` as ParseKeys)}
      </p>
    )
  }
  if (ok) {
    return (
      <p className="form-msg form-msg--ok" role="status">
        <Icon name="check" />
        {ok}
      </p>
    )
  }
  return null
}
