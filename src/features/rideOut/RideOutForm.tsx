import type { ParseKeys } from 'i18next'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import { bikeLabel, type Bike } from '../../lib/api/garage'
import type { BikesVisibility } from '../../lib/api/profile'
import {
  postRideOut,
  type RideKind,
  type RideOut,
  type RideOutErrorKey,
  type RideOutFields,
  type RideOutResult,
  type RidePace,
  type RidePoint,
  type RideVisibility,
} from '../../lib/api/rideOuts'
import { useOnline } from '../../pwa/useOnline'
import { BikeThumb } from '../garage/BikeThumb'
import { useMapPicker } from '../map/useMapPicker'
import { ChoiceGroup } from '../profile/ChoiceGroup'
import {
  addDays,
  DAYS_AHEAD,
  DESTINATION_MAX,
  draftDeparture,
  draftReturn,
  LONG_RETURN_DAYS,
  localDate,
  MAX_RIDERS,
  MEETING_NAME_MAX,
  MIN_RIDERS,
  NOTE_MAX,
  readRideOutForm,
  tidyLine,
  type RideOutDraft,
  type RideOutFieldError,
} from './rideOutFields'
import { RideOutCard } from './RideOutCard'
import { startTownFor } from './startTown'
import { StartTownField } from './StartTownField'
import { useWhichBike } from './useWhichBike'
import './RideOut.css'

interface RideOutFormProps {
  initial: RideOutDraft
  /** The rider's bikes, the main bike first; null while they load or if they couldn't. */
  bikes: readonly Bike[] | null
  /** The rider's name and id, for the preview. */
  riderName: string | null
  riderId: string
  /** The rider's Privacy › My bikes, which decides who sees the bike; null while it loads. */
  bikesVisibility: BikesVisibility | null
  /**
   * Editing a ride (M5 task 4) rather than posting one: how many riders have joined (the group
   * can't be smaller than they and the leader), and how to save it.
   */
  editing?: {
    joined: number
    save: (fields: RideOutFields) => Promise<RideOutResult<string>>
  }
  onPosted: (rideId: string) => void
  /** Posting for a group (task 10): only its members see the ride. */
  group?: { id: string; name: string } | null
}

type FormError = RideOutFieldError | RideOutErrorKey

/** Which field a problem belongs to, to move the focus there. */
const FIELD_OF: Partial<Record<FormError, string>> = {
  destination: 'destination',
  meetingName: 'meeting',
  meetingPoint: 'point',
  departsPast: 'date',
  departsTooFarShort: 'date',
  departsTooFarLong: 'date',
  departsAt: 'date',
  backShort: 'back',
  backLong: 'back',
  returnsAt: 'back',
  note: 'note',
}

/** Problems the form found itself; the rest are the database's answers (rideOut.errors). */
const FORM_ERRORS: readonly string[] = [
  'destination',
  'meetingName',
  'meetingPoint',
  'departsPast',
  'departsTooFarShort',
  'departsTooFarLong',
  'backShort',
  'backLong',
  'note',
]

/**
 * Posting a ride-out (M5 task 2, RK-133, RK-170; D18, D38, D46): short or long, where to, the
 * meeting point on the map (never "my location"), when, the planned end, pace, who sees it, the
 * group size, learners, a note and the bike for this ride; with a preview of what riders see.
 * The same form edits a ride until it leaves (M5 task 4).
 */
export function RideOutForm({
  initial,
  bikes,
  riderName,
  riderId,
  bikesVisibility,
  editing,
  onPosted,
  group = null,
}: RideOutFormProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const pickPoint = useMapPicker()
  const pickBike = useWhichBike()
  const ids = useId()
  const [draft, setDraft] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<FormError | null>(null)
  // The preview's "Today" is counted from when the form opened, so it doesn't jump while typing.
  const [now] = useState(() => new Date())

  const set = <K extends keyof RideOutDraft>(key: K, value: RideOutDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }))
  // A new pin: the town is worked out again (D73).
  const setPoint = (point: RidePoint) =>
    setDraft((current) => ({ ...current, meetingPoint: point, startTown: null }))
  const startTown = startTownFor(draft.meetingPoint, draft.startTown)
  const today = localDate(now)
  const tomorrow = addDays(today, 1)
  const chosenBike =
    bikes?.find((bike) => bike.id === draft.bikeId) ?? bikes?.find((bike) => bike.isMain) ?? null
  // An edit can't make the group smaller than the riders already in and the leader.
  const fewestRiders = Math.max(MIN_RIDERS, editing ? editing.joined + 1 : MIN_RIDERS)

  // Moves the focus to the field a problem belongs to (each has the id `<ids>-<field>`).
  const focus = (field: string | undefined) => {
    if (field) document.getElementById(`${ids}-${field}`)?.focus()
  }

  async function post(event: FormEvent) {
    event.preventDefault()
    const read = readRideOutForm(draft, new Date())
    if (!read.ok) {
      setError(read.error)
      focus(FIELD_OF[read.error])
      return
    }
    setError(null)
    setBusy(true)
    const result = editing
      ? await editing.save(read.fields)
      : await postRideOut({ ...read.fields, groupId: group?.id ?? null })
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      focus(FIELD_OF[result.error])
      return
    }
    toast(editing ? t('rideOut.edit.saved') : t('rideOut.form.posted'))
    onPosted(result.value)
  }

  const preview: RideOut = {
    id: 'preview',
    leaderId: riderId,
    leaderName: riderName,
    leaderAvatarPath: null,
    // As a rider who isn't the leader's friend sees it: the bike only with My bikes on everyone
    // (on a friends-only ride, friends see it too).
    leaderBike:
      chosenBike &&
      (bikesVisibility === 'everyone' || (bikesVisibility === 'kin' && draft.visibility === 'kin'))
        ? bikeLabel(chosenBike)
        : null,
    leaderIsKin: false,
    kind: draft.kind,
    destination: tidyLine(draft.destination),
    departsAt: (draftDeparture(draft) ?? now).toISOString(),
    returnsAt: draftReturn(draft)?.toISOString() ?? null,
    pace: draft.pace,
    maxRiders: draft.maxRiders,
    riderCount: editing ? editing.joined + 1 : 1,
    learnersWelcome: draft.learnersWelcome,
    note: draft.note.trim() || null,
    visibility: draft.visibility,
    cancelled: false,
    planChangedAt: null,
    myPlanConfirmedAt: null,
    distanceKm: null,
    myRole: 'leader',
    startTown: startTown?.town ?? null,
    startTownNear: startTown?.near ?? false,
    meetingName: null,
    meetingPoint: null,
  }

  const errorText = error
    ? FORM_ERRORS.includes(error)
      ? t(`rideOut.form.errors.${error}` as ParseKeys)
      : t(`rideOut.errors.${error}` as ParseKeys)
    : null
  const invalid = (field: string) => (error && FIELD_OF[error] === field) || undefined

  const kinds: { value: RideKind; label: string; hint: string }[] = [
    { value: 'short', label: t('rideOut.form.kind.short'), hint: t('rideOut.form.kind.shortHint') },
    { value: 'long', label: t('rideOut.form.kind.long'), hint: t('rideOut.form.kind.longHint') },
  ]
  const paces: { value: RidePace; label: string; hint: string }[] = (
    ['chill', 'steady', 'spirited'] as const
  ).map((value) => ({
    value,
    label: t(`rideOut.pace.${value}`),
    hint: t(`rideOut.form.paceHints.${value}`),
  }))
  const visibilities: { value: RideVisibility; label: string; hint: string }[] = (
    ['kin', 'nearby', 'everyone'] as const
  ).map((value) => ({
    value,
    label: t(`rideOut.form.visibility.${value}`),
    hint: t(`rideOut.form.visibility.${value}Hint`),
  }))

  const latestDate = addDays(today, DAYS_AHEAD[draft.kind])

  return (
    <form className="profile-form ride-form" noValidate onSubmit={(event) => void post(event)}>
      <ChoiceGroup
        legend={t('rideOut.form.kind.legend')}
        name={`${ids}-kind`}
        choices={kinds}
        value={draft.kind}
        onChange={(kind) => set('kind', kind)}
        disabled={busy}
      />

      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-destination`}>
          {t('rideOut.form.destination')}
        </label>
        <div className="field">
          <Icon name="flag" />
          <input
            id={`${ids}-destination`}
            autoComplete="off"
            maxLength={DESTINATION_MAX}
            placeholder={t('rideOut.form.destinationPlaceholder')}
            aria-invalid={invalid('destination')}
            value={draft.destination}
            onChange={(event) => set('destination', event.target.value)}
          />
        </div>
      </div>

      <fieldset className="ride-form__group">
        <legend className="profile-label">{t('rideOut.form.meeting')}</legend>
        <label className="visually-hidden" htmlFor={`${ids}-meeting`}>
          {t('rideOut.form.meetingName')}
        </label>
        <div className="field">
          <Icon name="pin" />
          <input
            id={`${ids}-meeting`}
            autoComplete="off"
            maxLength={MEETING_NAME_MAX}
            placeholder={t('rideOut.form.meetingNamePlaceholder')}
            aria-invalid={invalid('meeting')}
            value={draft.meetingName}
            onChange={(event) => set('meetingName', event.target.value)}
          />
        </div>
        {draft.meetingPoint ? (
          <div className="card ride-point">
            <Icon name="pin" />
            <span className="ride-point__text">
              <b>{t('rideOut.form.pointSet')}</b>
              <small className="num">
                {draft.meetingPoint[1].toFixed(5)}, {draft.meetingPoint[0].toFixed(5)}
              </small>
            </span>
            <button
              id={`${ids}-point`}
              type="button"
              className="btn btn-ghost ride-inline-btn"
              aria-label={t('rideOut.form.changePointLabel')}
              disabled={busy}
              onClick={() =>
                pickPoint({
                  title: t('rideOut.form.meeting'),
                  initial: draft.meetingPoint,
                  onPick: setPoint,
                })
              }
            >
              {t('rideOut.form.change')}
            </button>
          </div>
        ) : (
          <button
            id={`${ids}-point`}
            type="button"
            className="btn btn-ghost"
            aria-invalid={invalid('point')}
            disabled={busy}
            onClick={() =>
              pickPoint({
                title: t('rideOut.form.meeting'),
                onPick: setPoint,
              })
            }
          >
            <Icon name="pin" />
            {t('rideOut.form.pickPoint')}
          </button>
        )}
        <StartTownField
          id={`${ids}-town`}
          pin={draft.meetingPoint}
          picked={draft.startTown}
          onPick={(town) => set('startTown', town)}
          disabled={busy}
        />
        <p className="profile-note">{t('rideOut.form.meetingNote')}</p>
      </fieldset>

      <fieldset className="ride-form__group">
        <legend className="profile-label">{t('rideOut.form.leaving')}</legend>
        <div className="chips">
          {[
            [today, t('rideOut.when.today')],
            [tomorrow, t('rideOut.when.tomorrow')],
          ].map(([date, label]) => (
            <button
              key={date}
              type="button"
              className="chip hit"
              aria-pressed={draft.date === date}
              disabled={busy}
              onClick={() => set('date', date)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="ride-form__pair">
          <div className="profile-field">
            <label className="ride-form__small-label" htmlFor={`${ids}-date`}>
              {t('rideOut.form.date')}
            </label>
            <div className="field">
              <input
                id={`${ids}-date`}
                type="date"
                min={today}
                max={latestDate}
                aria-invalid={invalid('date')}
                value={draft.date}
                onChange={(event) => set('date', event.target.value)}
              />
            </div>
          </div>
          <div className="profile-field">
            <label className="ride-form__small-label" htmlFor={`${ids}-time`}>
              {t('rideOut.form.time')}
            </label>
            <div className="field">
              <input
                id={`${ids}-time`}
                type="time"
                step={300}
                aria-invalid={invalid('date')}
                value={draft.time}
                onChange={(event) => set('time', event.target.value)}
              />
            </div>
          </div>
        </div>
        <div className="profile-field">
          <label className="ride-form__small-label" htmlFor={`${ids}-back`}>
            {draft.kind === 'short' ? t('rideOut.form.backShort') : t('rideOut.form.backLong')}
          </label>
          <div className="ride-form__back">
            <div className="field">
              {draft.kind === 'short' ? (
                <input
                  id={`${ids}-back`}
                  type="time"
                  step={300}
                  aria-invalid={invalid('back')}
                  value={draft.backTime}
                  onChange={(event) => set('backTime', event.target.value)}
                />
              ) : (
                <input
                  id={`${ids}-back`}
                  type="date"
                  min={draft.date}
                  max={addDays(draft.date, LONG_RETURN_DAYS)}
                  aria-invalid={invalid('back')}
                  value={draft.backDate}
                  onChange={(event) => set('backDate', event.target.value)}
                />
              )}
            </div>
            {(draft.kind === 'short' ? draft.backTime : draft.backDate) ? (
              <button
                type="button"
                className="iconbtn"
                aria-label={t('rideOut.form.clearBack')}
                disabled={busy}
                onClick={() => set(draft.kind === 'short' ? 'backTime' : 'backDate', '')}
              >
                <Icon name="x" />
              </button>
            ) : null}
          </div>
        </div>
      </fieldset>

      <ChoiceGroup
        legend={t('rideOut.form.pace')}
        name={`${ids}-pace`}
        choices={paces}
        value={draft.pace}
        onChange={(pace) => set('pace', pace)}
        disabled={busy}
      />

      {draft.visibility === 'group' ? (
        <div className="profile-field">
          <span className="profile-label">{t('rideOut.form.visibility.legend')}</span>
          <p className="card ride-form__group">
            {group
              ? t('rideOut.form.forGroup', { group: group.name })
              : t('rideOut.form.groupRide')}
          </p>
        </div>
      ) : (
        <ChoiceGroup
          legend={t('rideOut.form.visibility.legend')}
          name={`${ids}-visibility`}
          choices={visibilities}
          value={draft.visibility}
          onChange={(visibility) => set('visibility', visibility)}
          disabled={busy}
          note={t('rideOut.form.whoSees')}
        />
      )}

      <div className="card ride-form__toggles">
        <div className="ride-form__row">
          <span className="ride-form__row-text" id={`${ids}-size`}>
            {t('rideOut.form.size')}
            <small>{t('rideOut.form.sizeHint')}</small>
          </span>
          <span className="ride-stepper" role="group" aria-labelledby={`${ids}-size`}>
            <button
              type="button"
              className="iconbtn"
              aria-label={t('rideOut.form.fewer')}
              disabled={busy || draft.maxRiders <= fewestRiders}
              onClick={() => set('maxRiders', Math.max(fewestRiders, draft.maxRiders - 1))}
            >
              <Icon name="minus" />
            </button>
            <output className="num" aria-live="polite">
              {draft.maxRiders}
            </output>
            <button
              type="button"
              className="iconbtn"
              aria-label={t('rideOut.form.more')}
              disabled={busy || draft.maxRiders >= MAX_RIDERS}
              onClick={() => set('maxRiders', Math.min(MAX_RIDERS, draft.maxRiders + 1))}
            >
              <Icon name="plus" />
            </button>
          </span>
        </div>
        <label className="ride-form__row" htmlFor={`${ids}-learners`}>
          <span className="ride-form__row-text">
            {t('rideOut.form.learners')}
            <small>{t('rideOut.form.learnersHint')}</small>
          </span>
          <input
            id={`${ids}-learners`}
            type="checkbox"
            role="switch"
            className="ride-switch"
            disabled={busy}
            checked={draft.learnersWelcome}
            onChange={(event) => set('learnersWelcome', event.target.checked)}
          />
        </label>
      </div>

      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-note`}>
          {t('rideOut.form.note')}
        </label>
        <textarea
          id={`${ids}-note`}
          className="ride-note"
          rows={3}
          maxLength={NOTE_MAX}
          placeholder={t('rideOut.form.notePlaceholder')}
          aria-invalid={invalid('note')}
          aria-describedby={`${ids}-note-hint`}
          value={draft.note}
          onChange={(event) => set('note', event.target.value)}
        />
        <p className="profile-note ride-note__hint" id={`${ids}-note-hint`}>
          <span>{t('rideOut.form.noteWarning')}</span>
          <span className="num">
            {t('rideOut.form.noteCount', { used: draft.note.length, max: NOTE_MAX })}
          </span>
        </p>
      </div>

      {chosenBike ? (
        <div className="profile-field">
          <span className="profile-label" id={`${ids}-bike`}>
            {t('rideOut.form.bike')}
          </span>
          <div
            className="card bike-row ride-form__bike"
            aria-labelledby={`${ids}-bike`}
            role="group"
          >
            <BikeThumb bike={chosenBike} />
            <span className="bike-row__text">
              <b>{bikeLabel(chosenBike)}</b>
            </span>
            {bikes && bikes.length > 1 ? (
              <button
                type="button"
                className="btn btn-ghost ride-inline-btn"
                aria-label={t('rideOut.form.changeBikeLabel')}
                disabled={busy}
                onClick={() => pickBike(bikes, chosenBike.id, (bikeId) => set('bikeId', bikeId))}
              >
                {t('rideOut.form.change')}
              </button>
            ) : null}
          </div>
          {bikesVisibility ? (
            <p className="profile-note">
              {t(`rideOut.form.bikeSeenBy.${bikesVisibility}` as ParseKeys)}
            </p>
          ) : null}
        </div>
      ) : null}

      <section className="ride-form__preview" aria-labelledby={`${ids}-preview`}>
        <h2 className="profile-label" id={`${ids}-preview`}>
          {t('rideOut.form.preview')}
        </h2>
        <RideOutCard ride={preview} preview now={now} />
      </section>

      {editing && editing.joined > 0 ? (
        <p className="profile-note">{t('rideOut.edit.planNote')}</p>
      ) : null}
      {errorText ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {errorText}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !online}>
        <Icon name={editing ? 'check' : 'moto'} />
        {editing ? t('rideOut.edit.save') : t('rideOut.form.post')}
      </button>
      {!online ? (
        <p className="profile-note">
          {editing ? t('rideOut.edit.offline') : t('rideOut.form.offline')}
        </p>
      ) : null}
    </form>
  )
}
