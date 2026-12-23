import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../../components/icons/Icon'
import { useToast } from '../../../components/toast/toastContext'
import { TEXT_LANGUAGES } from '../../../lib/api/partners'
import {
  deleteCheckpoint,
  RADII,
  saveCheckpoint,
  type Checkpoint,
  type Texts,
} from '../../../lib/api/quests'
import { useOnline } from '../../../pwa/useOnline'
import type { LngLat } from '../../map/mapStyle'
import { useMapPicker } from '../../map/useMapPicker'
import {
  checkpointError,
  CP_HINT_MAX,
  CP_NAME_MAX,
  CP_RULE_MAX,
  type CheckpointFieldError,
} from './checkpointFields'
import { tidyTexts } from './questFields'

/**
 * One of a quest's checkpoints (M9 task 3, part 3c): its name, the photo it asks for and a hint, in
 * three languages; its place on the map and how near a rider must be (50–200 m). On a published
 * quest only the texts change.
 */
export function CheckpointForm({
  questId,
  fixed,
  position,
  checkpoint,
  onDone,
}: {
  questId: string
  /** The quest is published: place, radius and order stay. */
  fixed: boolean
  /** Where a new checkpoint goes: after the others. */
  position: number
  checkpoint: Checkpoint | null
  onDone: () => void
}) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const ids = useId()
  const pickPoint = useMapPicker()
  const [name, setName] = useState<Texts>(checkpoint?.name ?? {})
  const [photoRule, setPhotoRule] = useState<Texts>(checkpoint?.photoRule ?? {})
  const [hint, setHint] = useState<Texts>(checkpoint?.hint ?? {})
  const [point, setPoint] = useState<LngLat | null>(
    checkpoint ? [checkpoint.lng, checkpoint.lat] : null,
  )
  const [radiusM, setRadiusM] = useState(checkpoint?.radiusM ?? 200)
  const [error, setError] = useState<CheckpointFieldError | 'failed' | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const languageName = new Intl.DisplayNames([i18n.language], { type: 'language' })

  async function save(event: FormEvent) {
    event.preventDefault()
    const tidy = { name: tidyTexts(name), photoRule: tidyTexts(photoRule), hint: tidyTexts(hint) }
    const wrong = checkpointError({
      ...tidy,
      point: point ? { lng: point[0], lat: point[1] } : null,
      radiusM,
    })
    if (wrong || !point) return setError(wrong ?? 'cpPoint')
    setBusy(true)
    setError(null)
    const result = await saveCheckpoint(
      checkpoint?.id ?? null,
      questId,
      checkpoint?.position ?? position,
      {
        ...tidy,
        lng: point[0],
        lat: point[1],
        radiusM,
      },
    )
    setBusy(false)
    if (!result.ok) return setError('failed')
    toast(t('admin.quests.checkpointSaved'))
    onDone()
  }

  async function remove() {
    if (!checkpoint) return
    if (!confirming) return setConfirming(true)
    setBusy(true)
    const result = await deleteCheckpoint(checkpoint.id)
    setBusy(false)
    if (!result.ok) return setError('failed')
    toast(t('admin.quests.checkpointDeleted'))
    onDone()
  }

  const texts = (
    key: 'cpName' | 'cpRule' | 'cpHint',
    value: Texts,
    set: (texts: Texts) => void,
    max: number,
    area = false,
  ) =>
    TEXT_LANGUAGES.map((lang) => (
      <div className="profile-field" key={`${key}-${lang}`}>
        <label className="profile-label" htmlFor={`${ids}-${key}-${lang}`}>
          {t(`admin.quests.fields.${key}`, { language: languageName.of(lang) })}
        </label>
        {area ? (
          <textarea
            id={`${ids}-${key}-${lang}`}
            className="ride-note"
            maxLength={max}
            value={value[lang] ?? ''}
            onChange={(event) => set({ ...value, [lang]: event.target.value })}
          />
        ) : (
          <div className="field">
            <input
              id={`${ids}-${key}-${lang}`}
              autoComplete="off"
              maxLength={max}
              value={value[lang] ?? ''}
              onChange={(event) => set({ ...value, [lang]: event.target.value })}
            />
          </div>
        )}
      </div>
    ))

  return (
    <form className="profile-form" noValidate onSubmit={(event) => void save(event)}>
      <div className="profile-field">
        <span className="profile-label" id={`${ids}-point`}>
          {t('admin.quests.fields.cpPoint')}
        </span>
        <p className="profile-note num">
          {point ? `${point[1].toFixed(5)}, ${point[0].toFixed(5)}` : t('admin.places.noPoint')}
        </p>
        <button
          type="button"
          className="btn btn-ghost"
          aria-describedby={`${ids}-point`}
          disabled={busy || fixed}
          onClick={() =>
            pickPoint({ title: t('admin.quests.fields.cpPoint'), initial: point, onPick: setPoint })
          }
        >
          {t(point ? 'admin.places.changePoint' : 'admin.places.pickPoint')}
        </button>
      </div>
      <div className="profile-field">
        <span className="profile-label" id={`${ids}-radius`}>
          {t('admin.quests.fields.cpRadius')}
        </span>
        <div className="chips" role="group" aria-labelledby={`${ids}-radius`}>
          {RADII.map((radius) => (
            <button
              key={radius}
              type="button"
              className="chip hit"
              aria-pressed={radiusM === radius}
              disabled={fixed}
              onClick={() => setRadiusM(radius)}
            >
              {t('admin.quests.metres', { m: radius })}
            </button>
          ))}
        </div>
      </div>
      {texts('cpName', name, setName, CP_NAME_MAX)}
      {texts('cpRule', photoRule, setPhotoRule, CP_RULE_MAX, true)}
      {texts('cpHint', hint, setHint, CP_HINT_MAX, true)}
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`admin.quests.errors.${error}`)}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !online}>
        {t('admin.quests.saveCheckpoint')}
      </button>
      {checkpoint && !fixed ? (
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || !online}
          onClick={() => void remove()}
        >
          {t(confirming ? 'admin.partners.confirmDelete' : 'admin.quests.deleteCheckpoint')}
        </button>
      ) : null}
    </form>
  )
}
