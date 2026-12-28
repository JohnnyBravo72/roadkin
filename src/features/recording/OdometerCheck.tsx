import { useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../../components/toast/toastContext'
import { addOdometerReading, type GarageErrorKey } from '../../lib/api/garage'
import { getBikeService } from '../../lib/api/service'
import { useOnline } from '../../pwa/useOnline'
import { ODOMETER_MAX, wholeNumber } from '../garage/bikeFields'
import { GarageMessage } from '../garage/GarageMessage'

/**
 * Under "Which bike today?" (RK-168, M8 task 4): the odometer, when its last reading is over 30 days
 * or 1 000 recorded km old and a service item counts km. Never in the way: the ride starts without it.
 */
export function OdometerCheck({ bikeId }: { bikeId: string }) {
  const { t } = useTranslation()
  const id = useId()
  const toast = useToast()
  const online = useOnline()
  const [needed, setNeeded] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<GarageErrorKey | 'odometer' | null>(null)

  useEffect(() => {
    let current = true
    void getBikeService(bikeId).then((result) => {
      if (!current || !result.ok) return
      setNeeded(result.value.odometerCheck && result.value.items.some((item) => item.intervalKm))
    })
    return () => {
      current = false
    }
  }, [bikeId])

  async function save(event: FormEvent) {
    event.preventDefault()
    const km = wholeNumber(text)
    if (km === null || km === 'invalid' || km > ODOMETER_MAX) return setError('odometer')
    setError(null)
    setBusy(true)
    const result = await addOdometerReading(bikeId, km)
    setBusy(false)
    if (!result.ok) return setError(result.error)
    toast(t('garage.odometer.saved'))
    setNeeded(false)
  }

  if (!needed || !online) return null
  return (
    <form className="card odometer-check" noValidate onSubmit={(event) => void save(event)}>
      <label htmlFor={id}>
        <b>{t('record.sheet.odometer')}</b>
        <small id={`${id}-why`}>{t('record.sheet.odometerWhy')}</small>
      </label>
      <div className="field">
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          aria-describedby={`${id}-why`}
          aria-label={t('record.sheet.odometer')}
          aria-invalid={error === 'odometer' || undefined}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <span className="field__unit" aria-hidden="true">
          {t('garage.kmUnit')}
        </span>
      </div>
      <GarageMessage error={error} />
      <button type="submit" className="btn btn-ghost btn-sm" disabled={busy || !text}>
        {t('garage.odometer.save')}
      </button>
    </form>
  )
}
