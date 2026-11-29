import { useState, type ReactNode, type Ref } from 'react'
import { getNavDirection } from '../../app/navDirection'

interface ScreenFrameProps {
  ref?: Ref<HTMLDivElement>
  children: ReactNode
}

/** One screen's scroll area. It slides in from the side the navigation came from. */
export function ScreenFrame({ ref, children }: ScreenFrameProps) {
  // Read once when the screen mounts: the direction of the navigation that brought it in.
  const [direction] = useState(getNavDirection)

  return (
    <div ref={ref} className="screen" data-dir={direction}>
      {children}
    </div>
  )
}
