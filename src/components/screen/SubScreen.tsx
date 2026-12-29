import type { ReactElement, ReactNode } from 'react'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { Art } from '../art/Art'
import type { ArtName } from '../art/drawings'
import { BackButton } from '../BackButton'
import { Cover } from '../cover/Cover'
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
  /**
   * A picture behind the first row: a cover in partner-media (its path), or a drawing. On a photo the title stands on its dark lower end; without one,
   * the drawing has the picture to itself and the title comes below it: one of ours by name, or
   * Pitstop's own on the page itself. Neither yet: still loading.
   */
  hero?: { photo: string | null; art: ArtName | ReactElement | null }
  children?: ReactNode
}

/** A screen opened from a tab or from Settings: Back in the first row, then its title. */
export function SubScreen({
  title,
  eyebrow,
  intro,
  className,
  hero,
  fallback,
  children,
}: SubScreenProps) {
  useDocumentTitle(title)
  const drawn = hero && !hero.photo && hero.art
  const classes = [
    'wrap inner',
    hero && 'has-hero',
    drawn && 'has-art',
    drawn && typeof drawn !== 'string' && 'has-own-art',
    className,
  ]
  return (
    <div className={classes.filter(Boolean).join(' ')}>
      {hero ? (
        <div className="sub-hero" aria-hidden="true">
          {hero.photo ? <Cover path={hero.photo} size="large" /> : null}
          {typeof drawn === 'string' ? <Art name={drawn} /> : drawn}
        </div>
      ) : null}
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
