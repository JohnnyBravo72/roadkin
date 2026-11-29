import { Link } from 'react-router'
import { Icon } from './icons/Icon'
import type { IconName } from './icons/iconNames'
import './NavCard.css'

interface NavCardProps {
  to: string
  icon: IconName
  title: string
  hint: string
  /** sun = weather / rewards (gold); neutral otherwise. */
  tone?: 'sun' | 'neutral'
}

/** A card-shaped link to another screen (prototype .listrow.as-btn). */
export function NavCard({ to, icon, title, hint, tone = 'neutral' }: NavCardProps) {
  return (
    <Link to={to} className="card nav-card">
      <span className={`nav-card__icon nav-card__icon--${tone}`}>
        <Icon name={icon} />
      </span>
      <span className="nav-card__text">
        <b>{title}</b>
        <small>{hint}</small>
      </span>
      <Icon name="next" className="nav-card__chevron" />
    </Link>
  )
}
