import { useEffect, useState } from 'react'
import { paths } from '../app/paths'
import { SubScreen } from '../components/screen/SubScreen'
import { useToast } from '../components/toast/toastContext'
import { buildReport, clock, duration, km, parseKm } from '../features/recording/report'
import { SIGNAL_EVERY_MS } from '../features/recording/session'
import { useRecordingTest } from '../features/recording/useRecordingTest'
import './RecordingTestScreen.css'

// The December recording test (M8 task 1, D22): a tool for the team, opened by tapping the
// version in Settings › About five times. Deliberately NOT translated, like the style check
// page: the testers read English, and nobody else ever sees it. Removed once Record ships (M8).
const TEXT = {
  title: 'Recording test',
  eyebrow: 'December 2026 · for the team',
  intro:
    'Start while parked and stop when parked again. A passenger handles the phone; the driver never touches it. Keep RoadKin in front with the screen on, except for the planned tests: lock the screen, take a call, open another app, cut the network, a 10-minute stop.',
  privacy:
    'The track stays on this phone, and Clear deletes it. The report has times, gaps and distances, never a position.',
  start: 'Start recording',
  stop: 'Stop recording',
  resume: 'Resume recording',
  interrupted:
    'This recording was interrupted: the page was left, closed or reloaded. Resume to carry on, or stop it.',
  gpsBlocked:
    'RoadKin may not use the GPS. Allow location for RoadKin in the phone settings, then try again.',
  since: 'Recording since',
  readings: 'Readings',
  distance: 'Distance',
  lastReading: 'Last reading',
  screen: 'Screen kept on',
  network: 'Network',
  signals: '"Still recording" signals',
  reference: 'Reference app, km',
  referenceHint: 'From the third phone that recorded the same drive.',
  report: 'Report',
  copy: 'Copy report',
  copied: 'Report copied.',
  copyFailed: 'Could not copy: take a screenshot instead.',
  clear: 'Clear this run',
  clearConfirm: 'Tap again: deletes the track from this phone',
}

/** Settings › About › (5 taps on the version) › Recording test. */
export function RecordingTestScreen() {
  const test = useRecordingTest()
  const { session, recording } = test
  const toast = useToast()
  const [referenceText, setReferenceText] = useState('')
  const [clearArmed, setClearArmed] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  // The live numbers move once a second while recording.
  useEffect(() => {
    if (!recording) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [recording])

  const report = session ? buildReport(session, parseKm(referenceText), now) : null
  const unfinished = session !== null && session.stoppedAt === null

  async function copy() {
    if (!report) return
    try {
      await navigator.clipboard.writeText(report.text)
      toast(TEXT.copied)
    } catch {
      toast(TEXT.copyFailed, { icon: 'alert' })
    }
  }

  function clear() {
    if (!clearArmed) {
      setClearArmed(true)
      return
    }
    setClearArmed(false)
    setReferenceText('')
    test.clear()
  }

  const lastFix = session?.fixes.at(-1)
  const nextSignal = session
    ? session.startedAt +
      (Math.floor((now - session.startedAt) / SIGNAL_EVERY_MS) + 1) * SIGNAL_EVERY_MS
    : null

  return (
    <SubScreen title={TEXT.title} eyebrow={TEXT.eyebrow} intro={TEXT.intro} fallback={paths.about}>
      <div className="rec-test">
        <p className="rec-test__note">{TEXT.privacy}</p>
        {test.gpsBlocked ? (
          <p className="form-msg" role="alert">
            {TEXT.gpsBlocked}
          </p>
        ) : null}

        {!session ? (
          <button type="button" className="btn btn-primary" onClick={test.start}>
            {TEXT.start}
          </button>
        ) : null}

        {unfinished && !recording ? (
          <>
            <p className="rec-test__warn" role="status">
              {TEXT.interrupted}
            </p>
            <button type="button" className="btn btn-primary" onClick={test.resume}>
              {TEXT.resume}
            </button>
            <button type="button" className="btn btn-ghost" onClick={test.stop}>
              {TEXT.stop}
            </button>
          </>
        ) : null}

        {session && unfinished && recording && report ? (
          <>
            <dl className="card rec-test__live" aria-live="off">
              <div>
                <dt>{TEXT.since}</dt>
                <dd className="num">
                  {clock(session.startedAt)} · {duration(now - session.startedAt)}
                </dd>
              </div>
              <div>
                <dt>{TEXT.readings}</dt>
                <dd className="num">{report.summary.readings}</dd>
              </div>
              <div>
                <dt>{TEXT.distance}</dt>
                <dd className="num">{km(report.summary.distanceM)} km</dd>
              </div>
              <div>
                <dt>{TEXT.lastReading}</dt>
                <dd className="num">
                  {lastFix ? `${duration(Math.max(0, now - lastFix.t))} ago` : 'none yet'}
                </dd>
              </div>
              <div>
                <dt>{TEXT.screen}</dt>
                <dd>{test.screenKeptOn ? 'yes' : 'no'}</dd>
              </div>
              <div>
                <dt>{TEXT.network}</dt>
                <dd>{test.online ? 'online' : 'offline'}</dd>
              </div>
              <div>
                <dt>{TEXT.signals}</dt>
                <dd className="num">
                  {session.signals.length} sent · next {nextSignal ? clock(nextSignal) : ''}
                </dd>
              </div>
            </dl>
            <button type="button" className="btn btn-primary" onClick={test.stop}>
              {TEXT.stop}
            </button>
          </>
        ) : null}

        {session && !unfinished && report ? (
          <>
            <div>
              <label className="profile-label" htmlFor="rec-reference">
                {TEXT.reference}
              </label>
              <div className="field">
                <input
                  id="rec-reference"
                  inputMode="decimal"
                  autoComplete="off"
                  value={referenceText}
                  onChange={(event) => setReferenceText(event.target.value)}
                />
                <span className="field__unit" aria-hidden="true">
                  km
                </span>
              </div>
              <p className="profile-note">{TEXT.referenceHint}</p>
            </div>
            <section className="card rec-test__report" aria-label={TEXT.report}>
              <pre>{report.text}</pre>
            </section>
            <button type="button" className="btn btn-primary" onClick={() => void copy()}>
              {TEXT.copy}
            </button>
            <button
              type="button"
              className={
                clearArmed
                  ? 'btn btn-ghost rec-test__clear is-armed'
                  : 'btn btn-ghost rec-test__clear'
              }
              onClick={clear}
              onBlur={() => setClearArmed(false)}
            >
              {clearArmed ? TEXT.clearConfirm : TEXT.clear}
            </button>
          </>
        ) : null}
      </div>
    </SubScreen>
  )
}
