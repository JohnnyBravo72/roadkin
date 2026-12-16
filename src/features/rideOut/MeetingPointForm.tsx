import type { ParseKeys } from 'i18next'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import { moveMeetingPoint, type RideOut, type RidePoint } from '../../lib/api/rideOuts'
import { useOnline } from '../../pwa/useOnline'
import { useMapPicker } from '../map/useMapPicker'
import { MEETING_NAME_MAX, tidyLine } from './rideOutFields'
import { startTownFor } from './startTown'
import { StartTownField } from './StartTownField'
import './RideOut.css'

interface MeetingPointFormProps {
  ride: RideOut
  onSaved: () => void
}

type MeetingError = 'meetingName' | 'meetingPoint'

/**
 * Move meeting point (M5 task 4, RK-102): the leader renames it or puts the pin somewhere else,
 * until 12 hours after departure, also when riders got separated on the way. A pin, never "my
 * location" (D46). Moving the pin is a plan change; a new name or another start town alone is not.
 */
export function MeetingPointForm({ ride, onSaved }: MeetingPointFormProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const pickPoint = useMapPicker()
  const ids = useId()
  const [name, setName] = useState(ride.meetingName ?? '')
  const [point, setPoint] = useState<RidePoint | null>(ride.meetingPoint)
  // The town riders see before they join (D73): the ride's, until the pin moves.
  const [startTown, setStartTown] = useState(ride.startTown)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MeetingError | null>(null)
  const [failed, setFailed] = useState<string | null>(null)

  const moved =
    point !== null && (point[0] !== ride.meetingPoint?.[0] || point[1] !== ride.meetingPoint?.[1])

  async function save(event: FormEvent) {
    event.preventDefault()
    const clean = tidyLine(name)
    if (!clean || clean.length > MEETING_NAME_MAX) {
      setError('meetingName')
      document.getElementById(`${ids}-name`)?.focus()
      return
    }
    if (!point) {
      setError('meetingPoint')
      document.getElementById(`${ids}-point`)?.focus()
      return
    }
    setError(null)
    setFailed(null)
    setBusy(true)
    const result = await moveMeetingPoint(
      ride.id,
      clean,
      point,
      startTownFor(point, startTown)?.town ?? null,
    )
    setBusy(false)
    if (!result.ok) {
      setFailed(
        t(
          result.error === 'closed'
            ? 'rideOut.meeting.closed'
            : (`rideOut.errors.${result.error}` as ParseKeys),
        ),
      )
      return
    }
    toast(t('rideOut.meeting.saved'))
    onSaved()
  }

  const errorText = error ? t(`rideOut.form.errors.${error}`) : failed

  return (
    <form className="profile-form ride-form" noValidate onSubmit={(event) => void save(event)}>
      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-name`}>
          {t('rideOut.form.meetingName')}
        </label>
        <div className="field">
          <Icon name="pin" />
          <input
            id={`${ids}-name`}
            autoComplete="off"
            maxLength={MEETING_NAME_MAX}
            placeholder={t('rideOut.form.meetingNamePlaceholder')}
            aria-invalid={error === 'meetingName' || undefined}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      </div>
      <div className="card ride-point">
        <Icon name="pin" />
        <span className="ride-point__text">
          <b>{moved ? t('rideOut.meeting.newPin') : t('rideOut.form.pointSet')}</b>
          {point ? (
            <small className="num">
              {point[1].toFixed(5)}, {point[0].toFixed(5)}
            </small>
          ) : null}
        </span>
        <button
          id={`${ids}-point`}
          type="button"
          className="btn btn-ghost ride-inline-btn"
          aria-label={t('rideOut.form.changePointLabel')}
          aria-invalid={error === 'meetingPoint' || undefined}
          disabled={busy}
          onClick={() =>
            pickPoint({
              title: t('rideOut.form.meeting'),
              initial: point,
              onPick: (picked) => {
                setPoint(picked)
                setStartTown(null)
              },
            })
          }
        >
          {t('rideOut.form.change')}
        </button>
      </div>
      <StartTownField
        id={`${ids}-town`}
        pin={point}
        picked={startTown}
        onPick={setStartTown}
        disabled={busy}
      />
      <p className="profile-note">{t('rideOut.form.meetingNote')}</p>
      {ride.riderCount > 1 ? <p className="profile-note">{t('rideOut.meeting.planNote')}</p> : null}
      {errorText ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {errorText}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !online}>
        <Icon name="check" />
        {t('rideOut.meeting.save')}
      </button>
      {!online ? <p className="profile-note">{t('rideOut.edit.offline')}</p> : null}
    </form>
  )
}
