import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../../components/icons/Icon'
import type { IconName } from '../../../components/icons/iconNames'
import { useToast } from '../../../components/toast/toastContext'
import { TEXT_LANGUAGES } from '../../../lib/api/partners'
import {
  saveQuestTheme,
  THEME_ICONS,
  THEME_STATUSES,
  type QuestTheme,
  type QuestThemeFields,
} from '../../../lib/api/quests'
import { useOnline } from '../../../pwa/useOnline'
import { THEME_NAME_MAX, themeError, tidyTexts, type ThemeFieldError } from './questFields'

const EMPTY: QuestThemeFields = { slug: '', name: {}, icon: 'wave', position: 0, status: 'draft' }

/** A quest theme (M9 task 3): a short address name, its name in three languages, an icon. */
export function ThemeForm({ theme, onSaved }: { theme: QuestTheme | null; onSaved: () => void }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const ids = useId()
  const [fields, setFields] = useState<QuestThemeFields>(theme ?? EMPTY)
  const [error, setError] = useState<ThemeFieldError | 'taken' | 'failed' | null>(null)
  const [busy, setBusy] = useState(false)
  const languageName = new Intl.DisplayNames([i18n.language], { type: 'language' })

  async function save(event: FormEvent) {
    event.preventDefault()
    const tidy = { ...fields, slug: fields.slug.trim(), name: tidyTexts(fields.name) }
    const wrong = themeError(tidy)
    if (wrong) return setError(wrong)
    setBusy(true)
    setError(null)
    const result = await saveQuestTheme(theme?.id ?? null, tidy)
    setBusy(false)
    if (!result.ok) return setError('failed')
    if (result.value === 'taken') return setError('taken')
    toast(t('admin.quests.themeSaved'))
    onSaved()
  }

  return (
    <form className="profile-form" noValidate onSubmit={(event) => void save(event)}>
      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-slug`}>
          {t('admin.quests.fields.slug')}
        </label>
        <div className="field">
          <input
            id={`${ids}-slug`}
            autoComplete="off"
            maxLength={40}
            value={fields.slug}
            onChange={(event) => setFields({ ...fields, slug: event.target.value })}
          />
        </div>
        <p className="profile-note">{t('admin.quests.slugNote')}</p>
      </div>
      {TEXT_LANGUAGES.map((lang) => (
        <div className="profile-field" key={lang}>
          <label className="profile-label" htmlFor={`${ids}-name-${lang}`}>
            {t('admin.quests.fields.themeName', { language: languageName.of(lang) })}
          </label>
          <div className="field">
            <input
              id={`${ids}-name-${lang}`}
              autoComplete="off"
              maxLength={THEME_NAME_MAX}
              value={fields.name[lang] ?? ''}
              onChange={(event) =>
                setFields({ ...fields, name: { ...fields.name, [lang]: event.target.value } })
              }
            />
          </div>
        </div>
      ))}
      <div className="profile-field">
        <span className="profile-label" id={`${ids}-icon`}>
          {t('admin.quests.fields.icon')}
        </span>
        <div className="chips" role="group" aria-labelledby={`${ids}-icon`}>
          {THEME_ICONS.map((icon) => (
            <button
              key={icon}
              type="button"
              className="chip hit"
              aria-pressed={fields.icon === icon}
              aria-label={icon}
              onClick={() => setFields({ ...fields, icon })}
            >
              <Icon name={icon as IconName} />
            </button>
          ))}
        </div>
      </div>
      <div className="profile-field">
        <span className="profile-label" id={`${ids}-status`}>
          {t('admin.partners.fields.status')}
        </span>
        <div className="chips" role="group" aria-labelledby={`${ids}-status`}>
          {THEME_STATUSES.map((status) => (
            <button
              key={status}
              type="button"
              className="chip hit"
              aria-pressed={fields.status === status}
              onClick={() => setFields({ ...fields, status })}
            >
              {t(`partners.statuses.${status}`)}
            </button>
          ))}
        </div>
      </div>
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`admin.quests.errors.${error}`)}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !online}>
        {t('admin.quests.saveTheme')}
      </button>
    </form>
  )
}
