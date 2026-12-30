import { useCallback, useLayoutEffect, useState } from 'react'
import { phoneRecorder } from './phoneRecorder'

/**
 * Asks the phone, when a recording is about to start, whether battery saver would stop it once the
 * screen is off (its maker's rule decides, not battery saver alone), and again when the rider is
 * back from the settings: turned off, the warning goes.
 */
export function useSaverWarning(start: () => void) {
  const [recorder] = useState(phoneRecorder)
  const [warning, setWarning] = useState(false)

  // Listening from the moment the warning is on screen, not a little after it.
  useLayoutEffect(() => {
    if (!warning) return
    const again = () => {
      if (document.visibilityState === 'hidden') return
      void recorder?.saverStops().then(
        (stops) => setWarning(stops),
        () => {},
      )
    }
    document.addEventListener('visibilitychange', again)
    // The app's own word for it (PhoneRecorderPlugin.java).
    window.addEventListener('appInFront', again)
    return () => {
      document.removeEventListener('visibilitychange', again)
      window.removeEventListener('appInFront', again)
    }
  }, [recorder, warning])

  /** Starts, or shows the warning first. A phone that can't answer never holds a ride up. */
  const ask = useCallback(async () => {
    const stops = await (recorder?.saverStops() ?? Promise.resolve(false)).catch(() => false)
    if (stops) setWarning(true)
    else start()
  }, [recorder, start])

  return {
    warning,
    ask: () => void ask(),
    startAnyway: () => {
      setWarning(false)
      start()
    },
    turnOff: () => void recorder?.openSaver(),
  }
}
