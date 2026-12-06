import type { ReactNode } from 'react'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import './Screen.css'

interface TabScreenProps {
  title: string
  /** A line under the first row. */
  intro?: string
  children?: ReactNode
}

/** One of the five tabs: its title in the first row (level with the SOS pill), then its content. */
export function TabScreen({ title, intro, children }: TabScreenProps) {
  useDocumentTitle(title)
  return (
    <div className="wrap inner">
      <div className="first-row">
        <h1 className="h-l screen-title">{title}</h1>
      </div>
      {intro ? <p className="screen-intro">{intro}</p> : null}
      <div className="screen-stack">{children}</div>
    </div>
  )
}
