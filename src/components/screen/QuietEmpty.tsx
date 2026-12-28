import type { ReactNode } from 'react'
import { Icon } from '../icons/Icon'
import type { IconName } from '../icons/iconNames'
import './Screen.css'

/** Nothing here yet, on a calm screen: an icon, a line and an optional next step; no drawing. */
export function QuietEmpty({
  icon,
  text,
  children,
}: {
  icon: IconName
  text: string
  children?: ReactNode
}) {
  return (
    <div className="card quiet-empty">
      <span className="quiet-empty__icon">
        <Icon name={icon} />
      </span>
      <p>{text}</p>
      {children}
    </div>
  )
}
