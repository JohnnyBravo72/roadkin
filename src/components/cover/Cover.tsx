import { useEffect, useState, type ReactNode } from 'react'
import { coverNow, loadCover, type CoverSize, type ShownCover } from '../../lib/kept/covers'
import './Cover.css'

// Nothing to see, but an <img> with a source: no broken-picture sign while it waits.
const NOTHING =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

/**
 * A cover from the public bucket partner-media, at once when the phone has it, else fading in on
 * its calm dark box. The box never changes size: the CSS around it decides. `none` (our drawing)
 * shows only when there really is no cover (null), never while one is on its way or not known yet
 * (undefined).
 */
export function Cover({
  path,
  size,
  none = null,
  className,
  alt = '',
}: {
  path: string | null | undefined
  size: CoverSize
  none?: ReactNode
  className?: string
  alt?: string
}) {
  if (path === null) return none
  return <Picture key={path ?? ''} path={path} size={size} className={className} alt={alt} />
}

function Picture({
  path,
  size,
  className,
  alt,
}: {
  path: string | undefined
  size: CoverSize
  className?: string
  alt: string
}) {
  const [loaded, setLoaded] = useState<ShownCover | null>(null)
  const [painted, setPainted] = useState(false)
  const [back, setBack] = useState(0)
  const now = path === undefined ? null : coverNow(path, size)
  const done = loaded !== null || now?.exact === true

  useEffect(() => {
    if (path === undefined || done) return
    let current = true
    void loadCover(path, size).then((cover) => {
      if (current && cover) setLoaded(cover)
    })
    // It didn't load (no network): again once there is one.
    const retry = () => setBack((n) => n + 1)
    window.addEventListener('online', retry)
    return () => {
      current = false
      window.removeEventListener('online', retry)
    }
  }, [path, size, done, back])

  // The small one stands in for the large one: then nothing fades, it only gets sharper.
  const [stoodIn] = useState(now !== null)
  const url = loaded?.url ?? now?.url
  const fades = loaded?.fresh === true && !stoodIn
  return (
    <img
      className={['cover', fades && 'is-fresh', fades && painted && 'is-in', className]
        .filter(Boolean)
        .join(' ')}
      src={url ?? NOTHING}
      data-cover={path}
      data-waiting={url ? undefined : ''}
      onLoad={() => {
        if (url) setPainted(true)
      }}
      alt={alt}
    />
  )
}
