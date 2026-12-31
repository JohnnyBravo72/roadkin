import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { paths } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { bikeLabel, listMyBikes, type Bike } from '../../lib/api/garage'
import { inNativeApp } from '../../lib/nativeApp'
import { useOnline } from '../../pwa/useOnline'
import { useAuth } from '../auth/authContext'
import { useRecording } from './recordingContext'
import { OdometerCheck } from './OdometerCheck'
import { SaverWarning } from './SaverWarning'
import { useSaverWarning } from './useSaverWarning'
import './Recording.css'

const CHOICE_KEY = 'roadkin.startRide'

/** Not in every browser, and not in TypeScript's types: the iPhone doesn't tell a web page. */
type WithBattery = Navigator & { getBattery?: () => Promise<{ charging: boolean }> }

/**
 * Start ride's sheet (D69): Record this ride or Just ride, the last choice marked, with what pauses
 * a recording always in view; then which bike, for a rider with more than one (D41), and
 * its odometer when that needs a reading. The Android app records with the phone locked, so there it
 * asks for no holder and no charger, only about battery saver, which can stop it.
 */
export function StartChoice({ onJustRide }: { onJustRide: () => void }) {
  const { t } = useTranslation()
  const sheet = useSheet()
  const navigate = useNavigate()
  const online = useOnline()
  const { user } = useAuth()
  const { start } = useRecording()
  const [record, setRecord] = useState(() => localStorage.getItem(CHOICE_KEY) !== 'just')
  const [bikes, setBikes] = useState<Bike[]>([])
  const [chosen, setChosen] = useState<string | null>(null)
  const [charging, setCharging] = useState(true)
  const inApp = inNativeApp()
  const riderId = user?.id ?? null

  useEffect(() => {
    if (!riderId) return
    let current = true
    void listMyBikes(riderId).then((result) => {
      if (current && result.ok) setBikes(result.value)
    })
    void (navigator as WithBattery)
      .getBattery?.()
      .then((battery) => {
        if (current) setCharging(battery.charging)
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [riderId])

  const bikeId = chosen ?? bikes.find((bike) => bike.isMain)?.id ?? null

  const saver = useSaverWarning(() => {
    start(bikeId)
    // The recording takes the sheet's place in history.
    void navigate(paths.record, { replace: true })
  })

  function go() {
    localStorage.setItem(CHOICE_KEY, record ? 'record' : 'just')
    if (record) return saver.ask()
    sheet.close()
    onJustRide()
  }

  return (
    <div className="wrap start-choice">
      <h2 className="h-m">{t('record.sheet.title')}</h2>
      <button
        type="button"
        className="card start-choice__row"
        aria-pressed={record}
        onClick={() => setRecord(true)}
      >
        <Icon name="locate" />
        <span>
          <b>{t('record.sheet.record')}</b>
          <small>{t(inApp ? 'record.phone.recordText' : 'record.sheet.recordText')}</small>
        </span>
      </button>
      <button
        type="button"
        className="card start-choice__row"
        aria-pressed={!record}
        onClick={() => setRecord(false)}
      >
        <Icon name="helmet" />
        <span>
          <b>{t('record.sheet.just')}</b>
          <small>{t(inApp ? 'record.phone.justText' : 'record.sheet.justText')}</small>
        </span>
      </button>
      {record ? (
        <>
          <p className="start-choice__note">
            {t(inApp ? 'record.phone.note' : 'record.sheet.note')}
          </p>
          {!inApp && !charging ? (
            <p className="form-msg">
              <Icon name="bolt" />
              {t('record.sheet.charging')}
            </p>
          ) : null}
          {bikes.length > 1 ? (
            <div role="group" aria-labelledby="start-bike">
              <p className="start-choice__bike" id="start-bike">
                {t('record.sheet.bike')}
              </p>
              <div className="chips">
                {bikes.map((bike) => (
                  <button
                    key={bike.id}
                    type="button"
                    className="chip hit"
                    aria-pressed={bike.id === bikeId}
                    onClick={() => setChosen(bike.id)}
                  >
                    {bikeLabel(bike)}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {bikeId ? <OdometerCheck key={bikeId} bikeId={bikeId} /> : null}
        </>
      ) : null}
      {record && saver.warning ? (
        <SaverWarning onTurnOff={saver.turnOff} onStart={saver.startAnyway} />
      ) : (
        <button
          type="button"
          className="btn btn-primary"
          disabled={!record && !online}
          onClick={go}
        >
          {t(record ? 'record.sheet.go' : 'riding.start')}
        </button>
      )}
    </div>
  )
}
