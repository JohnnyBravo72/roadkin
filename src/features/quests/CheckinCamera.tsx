import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import {
  closeCamera,
  facingOf,
  hasOtherCamera,
  openCamera,
  type CameraErrorKey,
  type CameraFacing,
} from '../../lib/camera/qrCamera'
import type { BikeImage } from '../../lib/image/bikeImage'
import { photoFromVideo } from '../../lib/image/checkinImage'
import { rememberCamera, rememberedCamera } from './cameraChoice'

/**
 * The app's own camera for a check-in (M10 task 2, D49): a live viewfinder with the checkpoint's
 * photo rule on it, and Take photo. There is no file input, so no photo comes from the gallery.
 * The camera is on only while this is on screen. With two cameras, a button switches between back
 * and front (D91), remembered for the quest. The front one's preview is mirrored, as riders expect;
 * the photo is drawn from the picture itself, so signs in it stay readable.
 */
export function CheckinCamera({
  questId,
  rule,
  onShot,
  onProblem,
}: {
  questId: string
  /** What the photo must show. */
  rule: string
  onShot: (image: BikeImage) => void
  onProblem: (problem: CameraErrorKey) => void
}) {
  const { t } = useTranslation()
  const videoRef = useRef<HTMLVideoElement>(null)
  const [live, setLive] = useState(false)
  const [busy, setBusy] = useState(false)
  const [asked, setAsked] = useState<CameraFacing>(() => rememberedCamera(questId))
  /** Which way the camera on screen looks. */
  const [facing, setFacing] = useState<CameraFacing>(asked)
  const [canSwitch, setCanSwitch] = useState(false)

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
      const camera = await openCamera({ width: 1920, height: 1080 }, asked)
      if (!camera.ok) {
        if (stopped) return
        // Try again then starts with the back camera.
        rememberCamera(questId, 'environment')
        latest.current(camera.error)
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
      setFacing(facingOf(stream, asked))
      rememberCamera(questId, asked)
      void hasOtherCamera().then((other) => {
        if (!stopped) setCanSwitch(other)
      })
      const video = videoRef.current
      if (!video) return stop()
      video.srcObject = stream
      // Muted and inline, so phones let it start by itself; `autoplay` tries again if not.
      void video.play().catch(() => {})
      video.addEventListener('loadeddata', () => setLive(true), { once: true })
    }

    void start()
    return stop
  }, [asked, questId])

  function switchCamera() {
    // Off first: many phones run only one camera at a time.
    setLive(false)
    setAsked(asked === 'user' ? 'environment' : 'user')
  }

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
          className={`checkin-camera__video${facing === 'user' ? ' is-front' : ''}`}
          aria-label={t('quests.checkin.camera')}
          autoPlay
          muted
          playsInline
        />
        {canSwitch ? (
          <button
            type="button"
            className="iconbtn checkin-camera__switch"
            aria-label={t(asked === 'user' ? 'quests.checkin.toBack' : 'quests.checkin.toFront')}
            disabled={!live || busy}
            onClick={switchCamera}
          >
            <Icon name="camera-switch" />
          </button>
        ) : null}
        <p className="checkin-camera__rule">
          <Icon name="camera" />
          <span>{rule}</span>
        </p>
        {live ? null : (
          <p className="checkin-camera__starting" aria-busy="true">
            {t('quests.checkin.starting')}
          </p>
        )}
      </div>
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
