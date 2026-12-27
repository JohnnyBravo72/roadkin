import { useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../../components/toast/toastContext'
import type { KinApiResult } from '../../lib/api/kin'
import { questCoverUrl } from '../../lib/api/quests'
import { PHOTO_ACCEPT, type PhotoErrorKey } from '../../lib/image/avatarImage'
import { makeBikePhoto } from '../../lib/image/bikeImage'
import { useOnline } from '../../pwa/useOnline'
import { ProfileMessage } from '../profile/ProfileMessage'

/**
 * A cover in the public bucket partner-media: a quest's (M9 task 3, part 3d) or a library route's
 * (M12 task 3). A landscape photo re-encoded on the phone as bike photos are (at most 1 600 px,
 * 1 MB, no metadata), saved at once; also once published.
 */
export function CoverSection({
  id,
  coverPath,
  save,
  onChanged,
}: {
  id: string
  coverPath: string | null
  save: (image: { blob: Blob; extension: string } | null) => Promise<KinApiResult<string | null>>
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<PhotoErrorKey | 'failed' | null>(null)

  async function put(image: { blob: Blob; extension: string } | null) {
    setBusy(true)
    const result = await save(image)
    setBusy(false)
    if (!result.ok) return setError('failed')
    toast(t(image ? 'admin.quests.coverSaved' : 'admin.quests.coverRemoved'))
    onChanged()
  }

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError(null)
    setBusy(true)
    const made = await makeBikePhoto(file)
    setBusy(false)
    if (!made.ok) return setError(made.error)
    await put(made.image)
  }

  return (
    <section className="admin-section" aria-labelledby={`cover-${id}`}>
      <h2 className="h-m" id={`cover-${id}`}>
        {t('admin.quests.cover')}
      </h2>
      {coverPath ? (
        <img className="admin-cover" src={questCoverUrl(coverPath)} alt={t('admin.quests.cover')} />
      ) : (
        <p className="screen-note">{t('admin.quests.noCover')}</p>
      )}
      <button
        type="button"
        className="btn btn-ghost"
        disabled={busy || !online}
        onClick={() => input.current?.click()}
      >
        {t(coverPath ? 'admin.quests.changeCover' : 'admin.quests.addCover')}
      </button>
      {coverPath ? (
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || !online}
          onClick={() => void put(null)}
        >
          {t('admin.quests.removeCover')}
        </button>
      ) : null}
      <input
        ref={input}
        type="file"
        accept={PHOTO_ACCEPT}
        hidden
        aria-label={t('admin.quests.addCover')}
        onChange={(event) => void choose(event)}
      />
      {error === 'failed' ? (
        <p className="form-msg" role="alert">
          {t('admin.quests.errors.failed')}
        </p>
      ) : (
        <ProfileMessage error={error} />
      )}
    </section>
  )
}
