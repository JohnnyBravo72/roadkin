import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon } from '../icons/Icon'
import type { IconName } from '../icons/iconNames'
import './Screen.css'

/** Full-width rows in one card (the sketch's lists on Home and in Settings). */
export function RowList({ children }: { children: ReactNode }) {
  return <div className="card row-list">{children}</div>
}

interface RowLinkProps {
  to: string
  label: string
  icon?: IconName
  /** The current value, muted at the right end (e.g. the chosen language). */
  value?: string
  /** A quiet row (Delete account at the end of Account and profile). */
  muted?: boolean
}

/** A 54 px row opening another screen: icon, label, value, chevron. */
export function RowLink({ to, label, icon, value, muted = false }: RowLinkProps) {
  return (
    <Link to={to} className={muted ? 'row-link row-link--muted' : 'row-link'}>
      {icon ? <Icon name={icon} className="row-link__icon" /> : null}
      <span className="row-link__label">{label}</span>
      {value ? <span className="row-link__value">{value}</span> : null}
      <Icon name="next" className="row-link__chevron" />
    </Link>
  )
}

/** A row that only shows something (Login, Version): label and value, no chevron. */
export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="info-row">
      <span className="info-row__label">{label}</span>
      <span className="info-row__value">{children}</span>
    </div>
  )
}

/** An eyebrow heading over a group of rows (the sketch's "Who can see"). */
export function GroupHeading({ children }: { children: ReactNode }) {
  return <h2 className="eyebrow group-heading">{children}</h2>
}
