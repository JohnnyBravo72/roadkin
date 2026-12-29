import { useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../../components/icons/Icon'
import { Cover } from '../../../components/cover/Cover'
import { useToast } from '../../../components/toast/toastContext'
import {
  addPartnerPhoto,
  PARTNER_PHOTOS,
  removePartnerPhoto,
} from '../../../lib/api/partners'
import { PHOTO_ACCEPT, type PhotoErrorKey } from '../../../lib/image/avatarImage'
import { makeCover } from '../../../lib/image/coverImage'
import { useOnline } from '../../../pwa/useOnline'
import { ProfileMessage } from '../../profile/ProfileMessage'

/**
 * A partner's photos (D87): up to six, compressed on the phone as covers are (makeCover, no
 * metadata), each saved at once. Removing one deletes its file.
 */
export function PartnerPhotos({
  partnerId,
  name,
  paths,
  onChange,
}: {
  partnerId: string
  name: string
  paths: string[]
  onChange: (paths: string[]) => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<PhotoErrorKey | 'failed' | null>(null)

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError(null)
    setBusy(true)
    const made = await makeCover(file)
    const result = made.ok ? await addPartnerPhoto(partnerId, made.image, paths) : null
    setBusy(false)
    if (!made.ok) return setError(made.error)
    if (!result?.ok) return setError('failed')
    onChange(result.value)
    toast(t('admin.partners.photoSaved'))
  }

  async function remove(path: string) {
    setError(null)
    setBusy(true)
    const result = await removePartnerPhoto(partnerId, path, paths)
    setBusy(false)
    if (!result.ok) return setError('failed')
    onChange(result.value)
    toast(t('admin.partners.photoRemoved'))
  }

  return (
    <section className="admin-section" aria-labelledby="partner-photos">
      <h2 className="h-m" id="partner-photos">
        {t('admin.partners.photos')}
      </h2>
      <p className="screen-note">
        {t('admin.partners.photosNote', { count: paths.length, max: PARTNER_PHOTOS })}
      </p>
      {paths.length ? (
        <ul className="partner-photos">
          {paths.map((path, index) => (
            <li key={path}>
              <Cover
                path={path}
                size="small"
                alt={t('pitstop.partner.photo', { number: index + 1, name })}
              />
              <button
                type="button"
                className="iconbtn"
                disabled={busy || !online}
                aria-label={t('admin.partners.removePhoto', { number: index + 1 })}
                onClick={() => void remove(path)}
              >
                <Icon name="trash" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {paths.length < PARTNER_PHOTOS ? (
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || !online}
          onClick={() => input.current?.click()}
        >
          <Icon name="camera" />
          {t('admin.partners.addPhoto')}
        </button>
      ) : null}
      <input
        ref={input}
        type="file"
        accept={PHOTO_ACCEPT}
        hidden
        aria-label={t('admin.partners.addPhoto')}
        onChange={(event) => void choose(event)}
      />
      {error === 'failed' ? (
        <p className="form-msg" role="alert">
          {t('admin.partners.errors.failed')}
        </p>
      ) : (
        <ProfileMessage error={error} />
      )}
    </section>
  )
}
