import type { ReactNode } from 'react'
import { BackButton } from '../components/BackButton'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import './PlaceholderScreen.css'

interface PlaceholderScreenProps {
  title: string
  /** Names the milestone that brings the real screen. */
  eyebrow: string
  body: string
  /** Back button in the top bar (every screen except Home). */
  back?: boolean
  children?: ReactNode
}

/** Shared layout for screens that arrive in later milestones. */
export function PlaceholderScreen({
  title,
  eyebrow,
  body,
  back = true,
  children,
}: PlaceholderScreenProps) {
  useDocumentTitle(title)

  return (
    <div className="wrap inner">
      {back ? (
        <div className="backbar">
          <BackButton />
        </div>
      ) : null}
      <header className="placeholder__head">
        <span className="eyebrow">{eyebrow}</span>
        <h1 className="h-xl">{title}</h1>
        <p className="placeholder__body">{body}</p>
      </header>
      {children ? <div className="placeholder__extra">{children}</div> : null}
    </div>
  )
}
