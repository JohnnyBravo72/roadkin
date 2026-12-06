import { useTranslation } from 'react-i18next'
import { Icon } from '../icons/Icon'
import type { IconName } from '../icons/iconNames'
import './Screen.css'

interface SoonCardProps {
  icon: IconName
  title: string
  text: string
  /** What it will offer, in a muted line (e.g. Short · Long · Random). Never buttons. */
  parts?: string[]
}

/**
 * Something that isn't built yet, shown where it will be (DESIGN.md §4): a dashed card marked
 * "Soon". Not a link or a button, so nothing looks as if it works before it does.
 */
export function SoonCard({ icon, title, text, parts }: SoonCardProps) {
  const { t } = useTranslation()
  return (
    <section className="card soon-card">
      <div className="soon-card__head">
        <span className="soon-card__icon">
          <Icon name={icon} />
        </span>
        <h2 className="soon-card__title">{title}</h2>
        <span className="soon-tag">{t('screens.soon')}</span>
      </div>
      <p className="soon-card__text">{text}</p>
      {parts?.length ? <p className="soon-card__parts">{parts.join(' · ')}</p> : null}
    </section>
  )
}
