import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  closeCamera,
  loadFrameReader,
  openCamera,
  type CameraErrorKey,
} from '../../lib/camera/qrCamera'

export type ScannerProblem = CameraErrorKey | 'readerFailed'

interface QrScannerProps {
  /** Looks at nothing for now (e.g. SOS is open over it); the camera stays on. */
  paused: boolean
  /** A QR in front of the camera, whatever it says; called again while it stays there. */
  onText: (text: string) => void
  /** The camera or the reader didn't start, or the camera stopped. */
  onProblem: (problem: ScannerProblem) => void
}

const LOOK_EVERY_MS = 150

/**
 * The camera's picture with a frame to aim, reading any QR in it. Mounted means the camera is on:
 * unmounting it (leaving the screen, a rider found, the app in the background) turns it off.
 */
export function QrScanner({ paused, onText, onProblem }: QrScannerProps) {
  const { t } = useTranslation()
  const videoRef = useRef<HTMLVideoElement>(null)
  const [scanning, setScanning] = useState(false)

  // The running camera always uses the latest props, without restarting.
  const latest = useRef({ paused, onText, onProblem })
  useEffect(() => {
    latest.current = { paused, onText, onProblem }
  })

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | null = null
    let timer: number | undefined

    function stop() {
      stopped = true
      window.clearTimeout(timer)
      if (stream) closeCamera(stream)
      stream = null
    }

    function fail(problem: ScannerProblem) {
      if (stopped) return
      stop()
      latest.current.onProblem(problem)
    }

    async function start() {
      const camera = await openCamera()
      if (!camera.ok) return fail(camera.error)
      // Left while the phone was asking: off again at once.
      if (stopped) return closeCamera(camera.stream)
      stream = camera.stream
      // Another app took the camera, or the rider withdrew the permission.
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => fail('failed'))
      }
      const video = videoRef.current
      if (!video) return stop()
      video.srcObject = stream
      // Muted and inline, so phones let it start by itself; `autoplay` tries again if not.
      void video.play().catch(() => {})

      let read
      try {
        read = await loadFrameReader()
      } catch {
        return fail('readerFailed')
      }
      if (stopped) return
      setScanning(true)

      const look = () => {
        if (stopped) return
        const text = latest.current.paused ? null : read(video)
        if (text !== null) latest.current.onText(text)
        timer = window.setTimeout(look, LOOK_EVERY_MS)
      }
      look()
    }

    void start()
    return stop
  }, [])

  return (
    <div className="qr-view">
      <video
        ref={videoRef}
        className="qr-view__video"
        aria-label={t('kin.scan.camera')}
        autoPlay
        muted
        playsInline
      />
      <span className={scanning ? 'qr-view__frame is-on' : 'qr-view__frame'} aria-hidden="true" />
      {scanning ? null : <p className="qr-view__note">{t('kin.scan.starting')}</p>}
    </div>
  )
}
