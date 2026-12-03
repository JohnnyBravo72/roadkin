import type { ReactNode } from 'react'

export interface Choice<T extends string> {
  value: T
  label: string
  hint?: string
}

interface ChoiceGroupProps<T extends string> {
  legend: string
  /** The radio group's name, unique on the screen. */
  name: string
  choices: readonly Choice<T>[]
  value: T
  onChange: (value: T) => void
  disabled?: boolean
  /** A line under the choices. */
  note?: ReactNode
}

/** One choice out of a few, as large tappable rows (radio buttons underneath). */
export function ChoiceGroup<T extends string>({
  legend,
  name,
  choices,
  value,
  onChange,
  disabled = false,
  note,
}: ChoiceGroupProps<T>) {
  return (
    <fieldset className="choices" disabled={disabled}>
      <legend className="profile-label">{legend}</legend>
      {choices.map((choice) => (
        <label key={choice.value} className="choice">
          <input
            type="radio"
            name={name}
            value={choice.value}
            checked={value === choice.value}
            onChange={() => onChange(choice.value)}
          />
          <span className="choice__text">
            <span className="choice__label">{choice.label}</span>
            {choice.hint ? <span className="choice__hint">{choice.hint}</span> : null}
          </span>
        </label>
      ))}
      {note ? <p className="profile-note">{note}</p> : null}
    </fieldset>
  )
}
