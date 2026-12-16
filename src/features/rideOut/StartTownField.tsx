import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import type { RidePoint } from '../../lib/api/rideOuts'
import { startTownFor, startTowns } from './startTown'
import './RideOut.css'

interface StartTownFieldProps {
  id: string
  /** The meeting point's pin. Without one, or far from every town, there is nothing to show. */
  pin: RidePoint | null
  /** The leader's pick; null: the town worked out from the pin. */
  picked: string | null
  onPick: (town: string) => void
  disabled: boolean
}

/**
 * The town riders see before they join (D73): "Starts in Ogre". The leader can pick another one
 * nearby, from the list only, so no address or place name can get in.
 */
export function StartTownField({ id, pin, picked, onPick, disabled }: StartTownFieldProps) {
  const { t } = useTranslation()
  const shown = startTownFor(pin, picked)
  if (!pin || !shown) return null

  return (
    <div className="profile-field">
      <label className="ride-form__small-label" htmlFor={id}>
        {t('rideOut.form.startTown')}
      </label>
      <div className="field ride-town">
        <Icon name="flag" />
        <select
          id={id}
          value={shown.town}
          disabled={disabled}
          onChange={(event) => onPick(event.target.value)}
        >
          {startTowns(pin).map(({ town, near }) => (
            <option key={town} value={town}>
              {t(near ? 'rideOut.card.startsNear' : 'rideOut.card.startsIn', { town })}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
