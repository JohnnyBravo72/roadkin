import type { ReactNode } from 'react'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { BackButton } from '../BackButton'
import './Screen.css'

interface SubScreenProps {
  title: string
  /** The screen it opens from, above the title (e.g. Settings). */
  eyebrow?: string
  intro?: string
  /** For a screen with a layout of its own (the check-in camera fills the height). */
  className?: string
  /** Where Back goes when the app was opened on this screen. */
  fallback: string
  children?: ReactNode
}

/** A screen opened from a tab or from Settings: Back in the first row, then its title. */
export function SubScreen({
  title,
  eyebrow,
  intro,
  className,
  fallback,
  children,
}: SubScreenProps) {
  useDocumentTitle(title)
  return (
    <div className={className ? `wrap inner ${className}` : 'wrap inner'}>
      <div className="first-row backbar">
        <BackButton fallback={fallback} />
      </div>
      <header className="sub-head">
        {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
        <h1 className="h-l">{title}</h1>
        {intro ? <p className="sub-head__intro">{intro}</p> : null}
      </header>
      <div className="screen-stack">{children}</div>
    </div>
  )
}
