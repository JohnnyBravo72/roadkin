import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getBikeService, type ServiceRow } from '../../lib/api/service'
import { serviceName, serviceWhen } from './serviceText'

/**
 * A bike's next service on the Garage list (RK-168, M8 task 4), as Home's card shows it for the
 * main bike: the most urgent item bike_status() counts. Nothing while it loads, if it fails, or for
 * a bike with nothing counted.
 */
export function NextService({ bikeId }: { bikeId: string }) {
  const { t, i18n } = useTranslation()
  const [next, setNext] = useState<ServiceRow | null>(null)

  useEffect(() => {
    let current = true
    void getBikeService(bikeId).then((result) => {
      if (current && result.ok) {
        setNext(result.value.items.find((row) => row.status.due !== null) ?? null)
      }
    })
    return () => {
      current = false
    }
  }, [bikeId])

  const due = next?.status.due
  if (!next || !due) return null
  return (
    <small className={`bike-row__service is-${due}`}>
      {t('garage.nextService', {
        item: serviceName(next, t),
        when: serviceWhen(next.status, t, i18n.language),
      })}
    </small>
  )
}
