import type { IconName } from './iconNames'

interface IconProps {
  name: IconName
  className?: string
}

/** A stroke icon from the sprite. Decorative: give the surrounding control its own label. */
export function Icon({ name, className }: IconProps) {
  return (
    <svg className={className ? `i ${className}` : 'i'} aria-hidden="true" focusable="false">
      <use href={`#i-${name}`} />
    </svg>
  )
}
