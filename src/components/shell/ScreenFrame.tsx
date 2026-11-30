import { useState, type ReactNode, type Ref } from 'react'
import { getNavDirection } from '../../app/navDirection'

interface ScreenFrameProps {
  ref?: Ref<HTMLDivElement>
  /** Called as the screen scrolls: true once it has left the top, false back at the top. */
  onScrolled?: (scrolled: boolean) => void
  children: ReactNode
}

/** One screen's scroll area. It slides in from the side the navigation came from. */
export function ScreenFrame({ ref, onScrolled, children }: ScreenFrameProps) {
  // Read once when the screen mounts: the direction of the navigation that brought it in.
  const [direction] = useState(getNavDirection)

  return (
    <div
      ref={ref}
      className="screen"
      data-dir={direction}
      onScroll={onScrolled ? (event) => onScrolled(event.currentTarget.scrollTop > 0) : undefined}
    >
      {children}
    </div>
  )
}
