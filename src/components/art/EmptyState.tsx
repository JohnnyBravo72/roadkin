import type { ReactNode } from 'react'
import { Art } from './Art'
import type { ArtName } from './drawings'

/** Nothing here yet, said kindly: artwork, the text and an optional way on. */
export function EmptyState({
  art,
  text,
  children,
}: {
  art: ArtName
  text: string
  children?: ReactNode
}) {
  return (
    <div className="card card--flush empty-state">
      <Art name={art} />
      <div className="empty-state__body">
        <p>{text}</p>
        {children}
      </div>
    </div>
  )
}
