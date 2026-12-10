import type { IconName } from '../../components/icons/iconNames'

/**
 * The nine bike types (D16 as changed by D41), in the order of the Garage's type picker. The
 * database keeps the same codes (bikes.type): cruiser = chopper/cruiser, sport = sport/street,
 * enduro = dirt/enduro and off-road, classic = classic/café racer.
 */
export const BIKE_TYPES = [
  'cruiser',
  'sport',
  'enduro',
  'adventure',
  'naked',
  'touring',
  'scooter',
  'classic',
  'other',
] as const

export type BikeType = (typeof BIKE_TYPES)[number]

const ICONS: Record<BikeType, IconName> = {
  cruiser: 'bike-cruiser',
  sport: 'bike-sport',
  enduro: 'bike-enduro',
  adventure: 'bike-adventure',
  naked: 'bike-naked',
  touring: 'bike-touring',
  scooter: 'bike-scooter',
  classic: 'bike-classic',
  // "Other", and a bike without a type yet (made from the old motorcycle text), use the generic
  // motorcycle, drawn filled like the types (D66).
  other: 'bike-other',
}

/** The icon for a bike type: the generic `bike-other` for "other", no type, or an unknown code. */
export function bikeTypeIcon(type: string | null | undefined): IconName {
  return type && (BIKE_TYPES as readonly string[]).includes(type)
    ? ICONS[type as BikeType]
    : 'bike-other'
}
