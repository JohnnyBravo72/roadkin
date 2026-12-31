import { useEffect, useState } from 'react'
import { paths } from '../app/paths'
import { SubScreen } from '../components/screen/SubScreen'
import { useToast } from '../components/toast/toastContext'
import { phoneRecorder } from '../features/recording/phoneRecorder'
import { buildPhoneReport } from '../features/recording/phoneReport'
import { usePhoneRecordingTest } from '../features/recording/usePhoneRecordingTest'
import { SaverWarning } from '../features/recording/SaverWarning'
import { useSaverWarning } from '../features/recording/useSaverWarning'
import { buildReport, clock, duration, km, parseKm } from '../features/recording/report'
import { SIGNAL_EVERY_MS } from '../features/recording/session'
import { useRecordingTest } from '../features/recording/useRecordingTest'
import '../features/recording/Recording.css'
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

/** The Android app records by itself, so its test is another one: lock it and ride. */
const PHONE_TEXT = {
  title: 'Locked-phone test',
  eyebrow: 'Android app · for the team',
  intro:
    'Start while parked, lock the phone and put it in a pocket. Ride as usual, for at least 30 minutes, with one long stop on the way. Parked again, unlock it, stop, and copy the report.',
  interrupted: 'The phone stopped the recorder. Resume to carry on, or stop to see the report.',
  gpsBlocked:
    'RoadKin needs your precise location. In the phone settings, allow Location for RoadKin test: "While using the app", with "Use precise location" on. Then try again.',
  gpsOff: "The phone's location is turned off. Turn it on, then try again.",
  busy: 'Record is recording a ride. Stop that first.',
  failed: "The recorder couldn't start. Close RoadKin test, open it again and retry.",
  notice: 'Android shows "Recording your ride" for as long as it records.',
  referenceHint: 'From the odometer, or another app that recorded the same ride.',
}

/** The app or the web page: which one never changes while it is open. */
const inApp = phoneRecorder() !== null
const useTest = inApp ? usePhoneRecordingTest : useRecordingTest
const text = inApp ? { ...TEXT, ...PHONE_TEXT } : TEXT

/** Settings › About › (5 taps on the version) › Recording test. */
export function RecordingTestScreen() {
  const test = useTest()
  const { session, recording } = test
  const saver = useSaverWarning(test.start)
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
  const reportText = inApp
    ? session && buildPhoneReport(session, parseKm(referenceText), now)
    : report?.text
  const unfinished = session !== null && session.stoppedAt === null

  async function copy() {
    if (!reportText) return
    try {
      await navigator.clipboard.writeText(reportText)
      toast(text.copied)
    } catch {
      toast(text.copyFailed, { icon: 'alert' })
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
    <SubScreen title={text.title} eyebrow={text.eyebrow} intro={text.intro} fallback={paths.about}>
      <div className="rec-test">
        <p className="rec-test__note">{text.privacy}</p>
        {test.gpsBlocked ? (
          <p className="form-msg" role="alert">
            {text.gpsBlocked}
          </p>
        ) : null}
        {test.problem ? (
          <p className="form-msg" role="alert">
            {
              PHONE_TEXT[
                test.problem === 'gpsOff' || test.problem === 'busy' ? test.problem : 'failed'
              ]
            }
          </p>
        ) : null}

        {!session && saver.warning ? (
          <SaverWarning onTurnOff={saver.turnOff} onStart={saver.startAnyway} />
        ) : null}
        {!session && !saver.warning ? (
          <button type="button" className="btn btn-primary" onClick={saver.ask}>
            {text.start}
          </button>
        ) : null}

        {unfinished && !recording ? (
          <>
            <p className="rec-test__warn" role="status">
              {text.interrupted}
            </p>
            <button type="button" className="btn btn-primary" onClick={test.resume}>
              {text.resume}
            </button>
            <button type="button" className="btn btn-ghost" onClick={test.stop}>
              {text.stop}
            </button>
          </>
        ) : null}

        {session && unfinished && recording && report ? (
          <>
            <dl className="card rec-test__live" aria-live="off">
              <div>
                <dt>{text.since}</dt>
                <dd className="num">
                  {clock(session.startedAt)} · {duration(now - session.startedAt)}
                </dd>
              </div>
              <div>
                <dt>{text.readings}</dt>
                <dd className="num">{report.summary.readings}</dd>
              </div>
              <div>
                <dt>{text.distance}</dt>
                <dd className="num">{km(report.summary.distanceM)} km</dd>
              </div>
              <div>
                <dt>{text.lastReading}</dt>
                <dd className="num">
                  {lastFix ? `${duration(Math.max(0, now - lastFix.t))} ago` : 'none yet'}
                </dd>
              </div>
              {inApp ? null : (
                <>
                  <div>
                    <dt>{text.screen}</dt>
                    <dd>{test.screenKeptOn ? 'yes' : 'no'}</dd>
                  </div>
                  <div>
                    <dt>{text.network}</dt>
                    <dd>{test.online ? 'online' : 'offline'}</dd>
                  </div>
                  <div>
                    <dt>{text.signals}</dt>
                    <dd className="num">
                      {session.signals.length} sent · next {nextSignal ? clock(nextSignal) : ''}
                    </dd>
                  </div>
                </>
              )}
            </dl>
            {inApp ? <p className="rec-test__note">{PHONE_TEXT.notice}</p> : null}
            <button type="button" className="btn btn-primary" onClick={test.stop}>
              {text.stop}
            </button>
          </>
        ) : null}

        {session && !unfinished && report ? (
          <>
            <div>
              <label className="profile-label" htmlFor="rec-reference">
                {text.reference}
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
              <p className="profile-note">{text.referenceHint}</p>
            </div>
            <section className="card rec-test__report" aria-label={text.report}>
              <pre>{reportText}</pre>
            </section>
            <button type="button" className="btn btn-primary" onClick={() => void copy()}>
              {text.copy}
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
              {clearArmed ? text.clearConfirm : text.clear}
            </button>
          </>
        ) : null}
      </div>
    </SubScreen>
  )
}
