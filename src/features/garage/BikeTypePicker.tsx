import type { ParseKeys } from 'i18next'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { BIKE_TYPES, bikeTypeIcon, type BikeType } from './bikeTypes'

interface BikeTypePickerProps {
  value: BikeType | null
  onChange: (type: BikeType) => void
  disabled?: boolean
}

/** The bike type as a 3 × 3 grid of icons with their names (native radios underneath). */
export function BikeTypePicker({ value, onChange, disabled }: BikeTypePickerProps) {
  const { t } = useTranslation()
  const name = useId()

  return (
    <fieldset className="bike-types" disabled={disabled}>
      <legend className="profile-label">{t('garage.form.type')}</legend>
      <div className="bike-types__grid">
        {BIKE_TYPES.map((type) => (
          <label key={type} className="bike-type">
            <input
              type="radio"
              name={name}
              value={type}
              checked={value === type}
              onChange={() => onChange(type)}
            />
            <Icon name={bikeTypeIcon(type)} />
            <span className="bike-type__name">{t(`garage.types.${type}` as ParseKeys)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
