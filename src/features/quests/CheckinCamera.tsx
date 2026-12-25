import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { closeCamera, openCamera, type CameraErrorKey } from '../../lib/camera/qrCamera'
import type { BikeImage } from '../../lib/image/bikeImage'
import { photoFromVideo } from '../../lib/image/checkinImage'

/**
 * The app's own camera for a check-in (M10 task 2, D49): a live viewfinder with the checkpoint's
 * photo rule on it, and Take photo. There is no file input, so no photo comes from the gallery.
 * The camera is on only while this is on screen.
 */
export function CheckinCamera({
  rule,
  onShot,
  onProblem,
}: {
  /** What the photo must show. */
  rule: string
  onShot: (image: BikeImage) => void
  onProblem: (problem: CameraErrorKey) => void
}) {
  const { t } = useTranslation()
  const videoRef = useRef<HTMLVideoElement>(null)
  const [live, setLive] = useState(false)
  const [busy, setBusy] = useState(false)

  // The running camera always reports to the latest handler, without restarting.
  const latest = useRef(onProblem)
  useEffect(() => {
    latest.current = onProblem
  })

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | null = null

    function stop() {
      stopped = true
      if (stream) closeCamera(stream)
      stream = null
    }

    async function start() {
      const camera = await openCamera({ width: 1920, height: 1080 })
      if (!camera.ok) {
        if (!stopped) latest.current(camera.error)
        return
      }
      // Left while the phone was asking: off again at once.
      if (stopped) return closeCamera(camera.stream)
      stream = camera.stream
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => {
          if (!stopped) latest.current('failed')
        })
      }
      const video = videoRef.current
      if (!video) return stop()
      video.srcObject = stream
      // Muted and inline, so phones let it start by itself; `autoplay` tries again if not.
      void video.play().catch(() => {})
      video.addEventListener('loadeddata', () => setLive(true), { once: true })
    }

    void start()
    return stop
  }, [])

  async function shoot() {
    const video = videoRef.current
    if (!video) return
    setBusy(true)
    const image = await photoFromVideo(video)
    setBusy(false)
    if (image) onShot(image)
    else latest.current('failed')
  }

  return (
    <div className="checkin-camera">
      <div className="checkin-camera__view">
        <video
          ref={videoRef}
          className="checkin-camera__video"
          aria-label={t('quests.checkin.camera')}
          autoPlay
          muted
          playsInline
        />
        <p className="checkin-camera__rule">
          <Icon name="camera" />
          {rule}
        </p>
      </div>
      {live ? null : (
        <p className="screen-note" aria-busy="true">
          {t('quests.checkin.starting')}
        </p>
      )}
      <button
        type="button"
        className="btn btn-primary"
        disabled={!live || busy}
        aria-busy={busy}
        onClick={() => void shoot()}
      >
        <Icon name="camera" />
        {t('quests.checkin.shoot')}
      </button>
    </div>
  )
}
