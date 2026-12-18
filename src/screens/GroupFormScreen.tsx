import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { groupPath, paths } from '../app/paths'
import { SubScreen } from '../components/screen/SubScreen'
import { Icon } from '../components/icons/Icon'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { GroupsLoading } from '../features/groups/GroupsPanels'
import { useGroupsOpen } from '../features/groups/useGroups'
import { ChoiceGroup } from '../features/profile/ChoiceGroup'
import {
  createGroup,
  GROUP_DESCRIPTION_MAX,
  GROUP_NAME_MAX,
  GROUP_NAME_MIN,
  GROUP_REGIONS,
  JOIN_MODES,
  type GroupErrorKey,
  type GroupRegion,
  type JoinMode,
} from '../lib/api/groups'
import { useOnline } from '../pwa/useOnline'
import '../features/groups/Groups.css'
import '../features/rideOut/RideOut.css'

/** Which field each error belongs to. */
const FIELD_OF: Partial<Record<GroupErrorKey, 'name' | 'description' | 'region' | 'mode'>> = {
  name: 'name',
  nameReserved: 'name',
  description: 'description',
  region: 'region',
  joinMode: 'mode',
  notReady: 'mode',
}

/**
 * Create a group (/groups/new, M7 task 7, RK-204; DESIGN.md, D71): a name, what it is about, a
 * region from the list (never a place) and who can get in. The database checks each rule again.
 */
export function GroupFormScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()
  const open = useGroupsOpen(status === 'signedIn')
  return (
    <SubScreen title={t('groups.form.title')} eyebrow={t('groups.title')} fallback={paths.groups}>
      {status === 'signedOut' ? (
        <SignInFirst text={t('groups.signInFirst')} />
      ) : status !== 'signedIn' ? null : open === null ? (
        <GroupsLoading />
      ) : open ? (
        <GroupForm />
      ) : (
        <p className="screen-note">{t('groups.notYet')}</p>
      )}
    </SubScreen>
  )
}

function GroupForm() {
  const { t } = useTranslation()
  const ids = useId()
  const navigate = useNavigate()
  const toast = useToast()
  const online = useOnline()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [region, setRegion] = useState<GroupRegion | null>(null)
  const [mode, setMode] = useState<JoinMode>('ask')
  const [error, setError] = useState<GroupErrorKey | null>(null)
  const [busy, setBusy] = useState(false)

  async function create(event: FormEvent) {
    event.preventDefault()
    const tidy = name.trim().replace(/\s+/g, ' ')
    if ([...tidy].length < GROUP_NAME_MIN || [...tidy].length > GROUP_NAME_MAX)
      return setError('name')
    if ([...description.trim()].length > GROUP_DESCRIPTION_MAX) return setError('description')
    if (!region) return setError('region')
    setBusy(true)
    setError(null)
    const result = await createGroup({ name: tidy, description, region, joinMode: mode })
    setBusy(false)
    if (!result.ok) return setError(result.error)
    toast(t('groups.form.created'), { icon: 'groups' })
    void navigate(groupPath(result.value), { replace: true })
  }

  const invalid = (field: string) => (error && FIELD_OF[error] === field) || undefined
  const modes = JOIN_MODES.map((value) => ({
    value,
    label: t(`groups.modes.${value}`),
    hint: t(`groups.modeHints.${value}`),
  }))

  return (
    <form className="profile-form ride-form" noValidate onSubmit={(event) => void create(event)}>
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
            placeholder={t('groups.form.namePlaceholder')}
            aria-invalid={invalid('name')}
            aria-describedby={`${ids}-name-hint`}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <p className="profile-note" id={`${ids}-name-hint`}>
          {t('groups.form.nameHint')}
        </p>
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
          aria-invalid={invalid('description')}
          aria-describedby={`${ids}-about-hint`}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <p className="profile-note ride-note__hint" id={`${ids}-about-hint`}>
          <span>{t('groups.form.descriptionHint')}</span>
          <span className="num">
            {t('groups.form.count', { used: description.length, max: GROUP_DESCRIPTION_MAX })}
          </span>
        </p>
      </div>

      <fieldset className="ride-form__group" aria-invalid={invalid('region')}>
        <legend className="profile-label">{t('groups.form.region')}</legend>
        <div className="chips">
          {GROUP_REGIONS.map((value) => (
            <button
              key={value}
              type="button"
              className="chip hit"
              aria-pressed={region === value}
              disabled={busy}
              onClick={() => setRegion(value)}
            >
              {t(`groups.regions.${value}`)}
            </button>
          ))}
        </div>
        <p className="profile-note">{t('groups.form.regionHint')}</p>
      </fieldset>

      <ChoiceGroup
        legend={t('groups.form.mode')}
        name={`${ids}-mode`}
        choices={modes}
        value={mode}
        onChange={setMode}
        disabled={busy}
        note={mode === 'invite' ? undefined : t('groups.form.listedNote')}
      />

      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`groups.errors.${error}`)}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !online} aria-busy={busy}>
        {t('groups.form.create')}
      </button>
    </form>
  )
}
