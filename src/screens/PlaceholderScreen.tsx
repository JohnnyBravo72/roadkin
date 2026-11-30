import type { ReactNode } from 'react'
import { BackButton } from '../components/BackButton'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import './PlaceholderScreen.css'

interface PlaceholderScreenProps {
  title: string
  /** Names the milestone that brings the real screen. */
  eyebrow: string
  body: string
  /** Back button in the first row (every screen except Home). */
  back?: boolean
  children?: ReactNode
}

/**
 * Shared layout for screens that arrive in later milestones. The first row, level with the
 * SOS pill, holds the Back button, or the eyebrow on screens without one (Home).
 */
export function PlaceholderScreen({
  title,
  eyebrow,
  body,
  back = true,
  children,
}: PlaceholderScreenProps) {
  useDocumentTitle(title)
  const eyebrowLabel = <span className="eyebrow">{eyebrow}</span>

  return (
    <div className="wrap inner">
      <div className={back ? 'first-row backbar' : 'first-row'}>
        {back ? <BackButton /> : eyebrowLabel}
      </div>
      <header className="placeholder__head">
        {back ? eyebrowLabel : null}
        <h1 className="h-xl">{title}</h1>
        <p className="placeholder__body">{body}</p>
      </header>
      {children ? <div className="placeholder__extra">{children}</div> : null}
    </div>
  )
}
