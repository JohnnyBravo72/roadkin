import type { TFunction } from 'i18next'
import type { Bike } from '../../lib/api/garage'
import { BIKE_TYPES } from './bikeTypes'

/** A number as the rider's language writes it ("12 480" in Latvian, "12,480" in English). */
export function formatNumber(value: number, language: string): string {
  return new Intl.NumberFormat(language).format(value)
}

/** The bike's type, engine size and odometer in one muted line: "Adventure · 1084 cc · 12 480 km". */
export function bikeDetails(
  bike: Pick<Bike, 'type' | 'cc' | 'odometerKm'>,
  t: TFunction,
  language: string,
): string {
  const parts: string[] = []
  if (bike.type && (BIKE_TYPES as readonly string[]).includes(bike.type)) {
    parts.push(t(`garage.types.${bike.type}` as never))
  }
  if (bike.cc) parts.push(t('garage.cc', { cc: formatNumber(bike.cc, language) }))
  if (bike.odometerKm !== null)
    parts.push(t('garage.km', { km: formatNumber(bike.odometerKm, language) }))
  return parts.join(' · ')
}
