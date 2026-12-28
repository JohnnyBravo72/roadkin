import type { ReactNode } from 'react'
import type { IconName } from '../icons/iconNames'
import { RoadArt } from './RoadArt'

/** Nothing here yet, said kindly: artwork, the text and an optional way on. */
export function EmptyState({
  icon,
  text,
  children,
}: {
  icon: IconName
  text: string
  children?: ReactNode
}) {
  return (
    <div className="card card--flush empty-state">
      <RoadArt icon={icon} />
      <div className="empty-state__body">
        <p>{text}</p>
        {children}
      </div>
    </div>
  )
}
