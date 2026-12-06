import type { ReactNode } from 'react'
import './ChoiceGroup.css'

export interface Choice<T extends string> {
  value: T
  label: string
  hint?: string
}

interface ChoiceGroupProps<T extends string> {
  legend: string
  /** Read by screen readers only (the screen's title already names the choice). */
  legendHidden?: boolean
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
  legendHidden = false,
  name,
  choices,
  value,
  onChange,
  disabled = false,
  note,
}: ChoiceGroupProps<T>) {
  return (
    <fieldset className="choices" disabled={disabled}>
      <legend className={legendHidden ? 'visually-hidden' : 'choices__legend'}>{legend}</legend>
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
      {note ? <p className="choices__note">{note}</p> : null}
    </fieldset>
  )
}
