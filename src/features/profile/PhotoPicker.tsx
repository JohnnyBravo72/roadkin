import { useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import type { PhotoChange } from '../../lib/api/profile'
import { makeAvatar, PHOTO_ACCEPT, type PhotoErrorKey } from '../../lib/image/avatarImage'
import { Avatar } from './Avatar'
import { ProfileMessage } from './ProfileMessage'

/** A photo change as the form holds it: a new photo also has an address to preview it. */
export type PhotoDraft =
  Exclude<PhotoChange, { kind: 'new' }> | (PhotoChange & { kind: 'new'; previewUrl: string })

interface PhotoPickerProps {
  /** The photo saved now. */
  savedPath: string | null
  draft: PhotoDraft
  onChange: (draft: PhotoDraft) => void
  /** A chosen photo is being made into a profile photo (Save waits for it). */
  working: boolean
  onWorking: (working: boolean) => void
  disabled?: boolean
}

/** The profile photo: preview, Choose or Change, and Remove. Nothing is saved until Save. */
export function PhotoPicker({
  savedPath,
  draft,
  onChange,
  working,
  onWorking,
  disabled = false,
}: PhotoPickerProps) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<PhotoErrorKey | null>(null)

  const shownPath = draft.kind === 'keep' ? savedPath : null
  const previewUrl = draft.kind === 'new' ? draft.previewUrl : null
  const hasPhoto = Boolean(shownPath ?? previewUrl)

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // Choosing the same photo again must still count as a change.
    event.target.value = ''
    if (!file) return
    onWorking(true)
    setError(null)
    const result = await makeAvatar(file)
    onWorking(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    onChange({
      kind: 'new',
      image: result.image,
      previewUrl: URL.createObjectURL(result.image.blob),
    })
  }

  return (
    <div className="photo-picker">
      <span className="profile-label" id="profile-photo">
        {t('profile.photo')}
      </span>
      <div className="photo-picker__row">
        <Avatar
          path={shownPath}
          src={previewUrl}
          size="l"
          label={hasPhoto ? t('profile.yourPhoto') : t('profile.noPhoto')}
        />
        <div className="photo-picker__actions">
          <button
            type="button"
            className="btn btn-ghost"
            aria-describedby="profile-photo-note"
            disabled={disabled || working}
            aria-busy={working}
            onClick={() => input.current?.click()}
          >
            <Icon name="camera" />
            {hasPhoto ? t('profile.changePhoto') : t('profile.choosePhoto')}
          </button>
          {hasPhoto ? (
            <button
              type="button"
              className="link-btn"
              disabled={disabled || working}
              onClick={() => {
                setError(null)
                onChange({ kind: 'remove' })
              }}
            >
              {t('profile.removePhoto')}
            </button>
          ) : null}
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept={PHOTO_ACCEPT}
        hidden
        aria-labelledby="profile-photo"
        onChange={(event) => void choose(event)}
      />
      <p className="profile-note" id="profile-photo-note">
        {t('profile.photoNote')}
      </p>
      <ProfileMessage error={error} />
    </div>
  )
}
