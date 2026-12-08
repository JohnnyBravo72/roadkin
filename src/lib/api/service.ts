import { supabase } from '../supabase'
import type { GarageErrorKey, GarageResult } from './garage'

/**
 * Service items of the rider's bikes (M4, RK-166, RK-167): each with an interval in km, in
 * months or both, and when it was last done. Owner only. The database works out what is due
 * (public.bike_status): this file only asks and saves.
 */

export const SERVICE_KINDS = [
  'service',
  'oil',
  'chain',
  'brakes',
  'tyres',
  'inspection',
  'other',
] as const
export type ServiceKind = (typeof SERVICE_KINDS)[number]

/** 'due' and 'soon' need attention (gold, never red); null: not enough known to tell. */
export type ServiceDue = 'due' | 'soon' | 'ok' | null

export interface ServiceItem {
  id: string
  kind: ServiceKind
  /** Only for 'other'. */
  name: string | null
  /** YYYY-MM-DD. */
  lastDoneOn: string | null
  lastDoneKm: number | null
  intervalKm: number | null
  intervalMonths: number | null
}

/** What bike_status() says about one item. */
export interface ServiceStatus {
  due: ServiceDue
  /** At this odometer reading it is due; null without a last-done km. */
  dueKm: number | null
  /** YYYY-MM-DD; null without a last-done date. */
  dueOn: string | null
  /** Negative once past; null without an odometer reading or a due km. */
  kmLeft: number | null
  daysLeft: number | null
}

export interface ServiceRow extends ServiceItem {
  status: ServiceStatus
}

/** A bike's service items, the most urgent first, and whether its odometer needs a reading. */
export interface BikeService {
  items: ServiceRow[]
  /** No odometer reading, or the latest is older than 30 days. */
  odometerCheck: boolean
}

export type ServiceFields = Omit<ServiceItem, 'id'>

/** The most service items a bike keeps (the database refuses an 11th). */
export const MAX_SERVICE_ITEMS = 10

const NO_STATUS: ServiceStatus = {
  due: null,
  dueKm: null,
  dueOn: null,
  kmLeft: null,
  daysLeft: null,
}

function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  if (error instanceof TypeError) return true
  const text = String((error as { message?: unknown } | null)?.message ?? '')
  return /failed to fetch|networkerror|load failed|network request failed/i.test(text)
}

function errorKey(error: unknown): GarageErrorKey {
  if (isNetworkError(error)) return 'network'
  const message = String((error as { message?: unknown } | null)?.message ?? '')
  if (message === 'bike.too_many_service_items') return 'tooManyItems'
  return 'unknown'
}

function oneOf<T extends string>(choices: readonly T[], value: string, fallback: T): T {
  return (choices as readonly string[]).includes(value) ? (value as T) : fallback
}

const ITEM_COLUMNS = 'id, kind, name, last_done_on, last_done_km, interval_km, interval_months'

interface ItemRow {
  id: string
  kind: string
  name: string | null
  last_done_on: string | null
  last_done_km: number | null
  interval_km: number | null
  interval_months: number | null
}

function toItem(row: ItemRow): ServiceItem {
  return {
    id: row.id,
    kind: oneOf(SERVICE_KINDS, row.kind, 'other'),
    name: row.name,
    lastDoneOn: row.last_done_on,
    lastDoneKm: row.last_done_km,
    intervalKm: row.interval_km,
    intervalMonths: row.interval_months,
  }
}

function toRow(fields: ServiceFields) {
  return {
    kind: fields.kind,
    name: fields.kind === 'other' ? fields.name : null,
    last_done_on: fields.lastDoneOn,
    last_done_km: fields.lastDoneKm,
    interval_km: fields.intervalKm,
    interval_months: fields.intervalMonths,
  }
}

interface StatusRow {
  item_id: string
  due: string | null
  due_km: number | null
  due_on: string | null
  km_left: number | null
  days_left: number | null
  odometer_check: boolean
}

function toStatus(row: StatusRow): ServiceStatus {
  return {
    due: row.due === 'due' || row.due === 'soon' || row.due === 'ok' ? row.due : null,
    dueKm: row.due_km,
    dueOn: row.due_on,
    kmLeft: row.km_left,
    daysLeft: row.days_left,
  }
}

/** A bike's service items with what is due, in bike_status() order (the most urgent first). */
export async function getBikeService(bikeId: string): Promise<GarageResult<BikeService>> {
  try {
    const [items, status] = await Promise.all([
      supabase().from('bike_service_items').select(ITEM_COLUMNS).eq('bike_id', bikeId),
      supabase().rpc('bike_status', { bike: bikeId }),
    ])
    if (items.error) return { ok: false, error: errorKey(items.error) }
    if (status.error) return { ok: false, error: errorKey(status.error) }
    const statuses = (status.data ?? []) as unknown as StatusRow[]
    const byId = new Map((items.data as ItemRow[]).map((row) => [row.id, toItem(row)]))
    const rows: ServiceRow[] = []
    for (const row of statuses) {
      const item = byId.get(row.item_id)
      if (!item) continue
      rows.push({ ...item, status: toStatus(row) })
      byId.delete(row.item_id)
    }
    // Added between the two answers: shown last, without a status until the next load.
    for (const item of byId.values()) rows.push({ ...item, status: NO_STATUS })
    return {
      ok: true,
      value: {
        items: rows,
        // With no items bike_status() has no rows; then only a missing reading matters.
        odometerCheck: statuses.length ? statuses[0].odometer_check : false,
      },
    }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

/** One service item of the rider's; 'notFound' if it isn't theirs or is gone. */
export async function getServiceItem(itemId: string): Promise<GarageResult<ServiceItem>> {
  try {
    const { data, error } = await supabase()
      .from('bike_service_items')
      .select(ITEM_COLUMNS)
      .eq('id', itemId)
      .maybeSingle()
    if (error) return { ok: false, error: errorKey(error) }
    return data ? { ok: true, value: toItem(data) } : { ok: false, error: 'notFound' }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

export async function addServiceItem(
  bikeId: string,
  fields: ServiceFields,
): Promise<GarageResult<void>> {
  try {
    const { error } = await supabase()
      .from('bike_service_items')
      .insert({ bike_id: bikeId, ...toRow(fields) })
    return error ? { ok: false, error: errorKey(error) } : { ok: true, value: undefined }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

export async function updateServiceItem(
  itemId: string,
  fields: ServiceFields,
): Promise<GarageResult<void>> {
  try {
    const { error } = await supabase()
      .from('bike_service_items')
      .update(toRow(fields))
      .eq('id', itemId)
    return error ? { ok: false, error: errorKey(error) } : { ok: true, value: undefined }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

export async function deleteServiceItem(itemId: string): Promise<GarageResult<void>> {
  try {
    const { error } = await supabase().from('bike_service_items').delete().eq('id', itemId)
    return error ? { ok: false, error: errorKey(error) } : { ok: true, value: undefined }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

/** Today on the rider's phone, as YYYY-MM-DD. */
export function today(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/**
 * Done today: the item starts again from today and, if given, this odometer km. A km that
 * differs from the bike's latest reading is also saved as a reading from the service.
 */
export async function markServiceDone(
  bikeId: string,
  itemId: string,
  km: number | null,
  latestKm: number | null,
  now = new Date(),
): Promise<GarageResult<void>> {
  try {
    const { error } = await supabase()
      .from('bike_service_items')
      .update({ last_done_on: today(now), last_done_km: km })
      .eq('id', itemId)
    if (error) return { ok: false, error: errorKey(error) }
    if (km !== null && km !== latestKm) {
      const reading = await supabase()
        .from('odometer_readings')
        .insert({ bike_id: bikeId, km, source: 'service' })
      if (reading.error) return { ok: false, error: errorKey(reading.error) }
    }
    return { ok: true, value: undefined }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}
