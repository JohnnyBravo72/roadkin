import { useId, useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../../../components/toast/toastContext'
import { Cover } from '../../../components/cover/Cover'
import { setPartnerLogo } from '../../../lib/api/partners'
import { makeAvatar, PHOTO_ACCEPT, type PhotoErrorKey } from '../../../lib/image/avatarImage'
import { useOnline } from '../../../pwa/useOnline'
import { ProfileMessage } from '../../profile/ProfileMessage'

/**
 * A partner's logo (M9 task 1, part 2b): re-encoded on the phone as a profile photo is (a 512 px
 * square, no metadata) and saved at once, into the public bucket. Removing it deletes the file.
 */
export function PartnerLogo({
  partnerId,
  name,
  path,
  onChange,
}: {
  partnerId: string
  name: string
  path: string | null
  onChange: (path: string | null) => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const ids = useId()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<PhotoErrorKey | 'failed' | null>(null)

  async function save(image: { blob: Blob; extension: string } | null) {
    setBusy(true)
    const result = await setPartnerLogo(partnerId, image, path)
    setBusy(false)
    if (!result.ok) return setError('failed')
    onChange(result.value)
    toast(t(image ? 'admin.partners.logoSaved' : 'admin.partners.logoRemoved'))
  }

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError(null)
    setBusy(true)
    const made = await makeAvatar(file)
    setBusy(false)
    if (!made.ok) return setError(made.error)
    await save(made.image)
  }

  return (
    <div className="profile-field">
      <span className="profile-label" id={`${ids}-logo`}>
        {t('admin.partners.fields.logo')}
      </span>
      {path ? (
        <Cover
          path={path}
          size="logo"
          className="admin-logo"
          alt={t('admin.partners.logoAlt', { name })}
        />
      ) : (
        <p className="profile-note">{t('admin.partners.noLogo')}</p>
      )}
      <button
        type="button"
        className="btn btn-ghost"
        disabled={busy || !online}
        onClick={() => input.current?.click()}
      >
        {t(path ? 'admin.partners.changeLogo' : 'admin.partners.addLogo')}
      </button>
      {path ? (
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || !online}
          onClick={() => void save(null)}
        >
          {t('admin.partners.removeLogo')}
        </button>
      ) : null}
      <input
        ref={input}
        type="file"
        accept={PHOTO_ACCEPT}
        hidden
        aria-labelledby={`${ids}-logo`}
        onChange={(event) => void choose(event)}
      />
      {error === 'failed' ? (
        <p className="form-msg" role="alert">
          {t('admin.partners.errors.failed')}
        </p>
      ) : (
        <ProfileMessage error={error} />
      )}
    </div>
  )
}
