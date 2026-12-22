import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '../../lib/motion'
import './LoginBackground.css'

// In public/media, so never in the offline shell (src/pwa/pwaOptions.ts): installing the app doesn't
// download them; Sign in asks for them when it opens.
const VIDEO = `${import.meta.env.BASE_URL}media/login-bg.mp4`
const POSTER = `${import.meta.env.BASE_URL}media/login-bg-poster.jpg`

/** The phone asks to save data (Data Saver, Low Data Mode where the browser tells). */
function savesData(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  return connection?.saveData === true
}

/**
 * Sign in's background: a short ride clip, muted, inline, looped and playing by itself, under a
 * night shade that keeps the text readable. Only its first frame (the poster) when the phone asks
 * for less motion or to save data, or when the clip can't load or play. Decoration only: hidden
 * from screen readers, and it never takes a tap.
 */
export function LoginBackground() {
  const [still, setStill] = useState(() => prefersReducedMotion() || savesData())
  const video = useRef<HTMLVideoElement>(null)

  // The setting can change while Sign in is open.
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => {
      if (query.matches) setStill(true)
    }
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])

  // Muted before it plays, as phones require for a clip that starts by itself. A refused play
  // (power saving) leaves the poster on screen, which is the same frame.
  useEffect(() => {
    const clip = video.current
    if (!clip) return
    clip.muted = true
    clip.defaultMuted = true
    const playing = clip.play() as Promise<void> | undefined
    playing?.catch(() => undefined)
  }, [still])

  return (
    <div className="login-bg" aria-hidden="true">
      {still ? (
        <img className="login-bg__media" src={POSTER} alt="" />
      ) : (
        <video
          ref={video}
          className="login-bg__media"
          src={VIDEO}
          poster={POSTER}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          disablePictureInPicture
          disableRemotePlayback
          onError={() => setStill(true)}
        />
      )}
    </div>
  )
}
