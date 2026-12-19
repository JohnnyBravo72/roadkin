import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { groupPath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { GroupBadge } from '../features/groups/GroupRow'
import { GroupsFailed, GroupsLoading } from '../features/groups/GroupsPanels'
import { useGroupPage } from '../features/groups/useGroups'
import { ProfileMessage } from '../features/profile/ProfileMessage'
import { saveGroupDetails, type GroupPhotoChange } from '../lib/api/groupPhotos'
import {
  GROUP_DESCRIPTION_MAX,
  GROUP_NAME_MAX,
  GROUP_NAME_MIN,
  type GroupErrorKey,
  type GroupPage,
} from '../lib/api/groups'
import { makeAvatar, PHOTO_ACCEPT, type PhotoErrorKey } from '../lib/image/avatarImage'
import { useOnline } from '../pwa/useOnline'
import '../features/groups/Groups.css'
import '../features/rideOut/RideOut.css'

/**
 * Edit group (/groups/<id>/edit, M7 task 9, RK-204, D71): its owner changes the name, what it is
 * about and the photo, which is made a 512 × 512 square on the phone without its location or
 * camera details. The database checks the same rules again.
 */
export function GroupEditScreen() {
  const { t } = useTranslation()
  const { status, user } = useAuth()
  const { groupId = '' } = useParams()
  return (
    <SubScreen
      title={t('groups.edit.title')}
      eyebrow={t('groups.title')}
      fallback={groupPath(groupId)}
    >
      {status === 'signedIn' && user ? (
        <EditLoader groupId={groupId} riderId={user.id} />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('groups.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}

function EditLoader({ groupId, riderId }: { groupId: string; riderId: string }) {
  const { t } = useTranslation()
  const { state, reload } = useGroupPage(groupId)
  if (state.status === 'loading') return <GroupsLoading />
  if (state.status === 'error') return <GroupsFailed error={state.error} onRetry={reload} />
  if (!state.value || state.value.myRole !== 'owner') {
    return <p className="screen-note">{t('groups.edit.onlyOwner')}</p>
  }
  return <EditForm group={state.value} riderId={riderId} />
}

type PhotoDraft =
  | Exclude<GroupPhotoChange, { kind: 'new' }>
  | (GroupPhotoChange & { kind: 'new'; previewUrl: string })

function EditForm({ group, riderId }: { group: GroupPage; riderId: string }) {
  const { t } = useTranslation()
  const ids = useId()
  const navigate = useNavigate()
  const toast = useToast()
  const online = useOnline()
  const input = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(group.name)
  const [description, setDescription] = useState(group.description ?? '')
  const [photo, setPhoto] = useState<PhotoDraft>({ kind: 'keep' })
  const [working, setWorking] = useState(false)
  const [photoError, setPhotoError] = useState<PhotoErrorKey | null>(null)
  const [error, setError] = useState<GroupErrorKey | null>(null)
  const [busy, setBusy] = useState(false)

  const shownPath = photo.kind === 'keep' ? group.photoPath : null
  const previewUrl = photo.kind === 'new' ? photo.previewUrl : null
  const hasPhoto = Boolean(shownPath ?? previewUrl)

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setWorking(true)
    setPhotoError(null)
    const result = await makeAvatar(file)
    setWorking(false)
    if (!result.ok) return setPhotoError(result.error)
    setPhoto({
      kind: 'new',
      image: result.image,
      previewUrl: URL.createObjectURL(result.image.blob),
    })
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    const tidy = name.trim().replace(/\s+/g, ' ')
    if ([...tidy].length < GROUP_NAME_MIN || [...tidy].length > GROUP_NAME_MAX)
      return setError('name')
    if ([...description.trim()].length > GROUP_DESCRIPTION_MAX) return setError('description')
    setBusy(true)
    setError(null)
    const change: GroupPhotoChange =
      photo.kind === 'new' ? { kind: 'new', image: photo.image } : photo
    const result = await saveGroupDetails(riderId, group, { name: tidy, description }, change)
    setBusy(false)
    if (!result.ok) return setError(result.error)
    toast(t('groups.edit.saved'))
    void navigate(groupPath(group.id), { replace: true })
  }

  return (
    <form className="profile-form ride-form" noValidate onSubmit={(event) => void save(event)}>
      <div className="profile-field">
        <span className="profile-label" id={`${ids}-photo`}>
          {t('groups.edit.photo')}
        </span>
        <div className="group-photo-picker__row">
          <GroupBadge name={name || group.name} photoPath={shownPath} src={previewUrl} large />
          <div className="group-photo-picker__actions">
            <button
              type="button"
              className="btn btn-ghost"
              aria-describedby={`${ids}-photo-note`}
              disabled={busy || working}
              aria-busy={working}
              onClick={() => input.current?.click()}
            >
              <Icon name="camera" />
              {hasPhoto ? t('groups.edit.changePhoto') : t('groups.edit.choosePhoto')}
            </button>
            {hasPhoto ? (
              <button
                type="button"
                className="link-btn"
                disabled={busy || working}
                onClick={() => {
                  setPhotoError(null)
                  setPhoto({ kind: 'remove' })
                }}
              >
                {t('groups.edit.removePhoto')}
              </button>
            ) : null}
          </div>
        </div>
        <input
          ref={input}
          type="file"
          accept={PHOTO_ACCEPT}
          hidden
          aria-labelledby={`${ids}-photo`}
          onChange={(event) => void choose(event)}
        />
        <p className="profile-note" id={`${ids}-photo-note`}>
          {t('groups.edit.photoNote')}
        </p>
        <ProfileMessage error={photoError} />
      </div>

      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-name`}>
          {t('groups.form.name')}
        </label>
        <div className="field">
          <Icon name="groups" />
          <input
            id={`${ids}-name`}
            autoComplete="off"
            maxLength={GROUP_NAME_MAX}
            aria-invalid={error === 'name' || error === 'nameReserved' || undefined}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      </div>

      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-about`}>
          {t('groups.form.description')}
        </label>
        <textarea
          id={`${ids}-about`}
          className="ride-note"
          rows={3}
          maxLength={GROUP_DESCRIPTION_MAX}
          aria-invalid={error === 'description' || undefined}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <p className="profile-note ride-note__hint">
          <span>{t('groups.form.descriptionHint')}</span>
          <span className="num">
            {t('groups.form.count', { used: description.length, max: GROUP_DESCRIPTION_MAX })}
          </span>
        </p>
      </div>

      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`groups.errors.${error}`)}
        </p>
      ) : null}
      <button
        type="submit"
        className="btn btn-primary"
        disabled={busy || working || !online}
        aria-busy={busy}
      >
        {t('groups.edit.save')}
      </button>
    </form>
  )
}
