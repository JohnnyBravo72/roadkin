import { randomUUID } from 'node:crypto'
import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'
import { uploadedFile, type StoredFile } from './profileMock'
import { RIDER } from './supabaseMock'

/**
 * The Garage (M4) answered inside the test like Supabase's REST and Storage APIs, with the rules
 * of supabase/migrations/*_bikes.sql: the first bike is Main, set_main_bike() moves it, deleting
 * the main bike makes the latest added one Main, 10 bikes and 6 photos a bike at most, photos only
 * as <rider id>/<bike id>/<milliseconds>.webp|.jpg in bike-photos, 1 MB, WebP or JPEG; service
 * items (10 a bike) and bike_status() as the database works them out. Register after
 * mockSupabaseAuth (and mockProfileServer): it answers only the Garage's tables.
 */

export interface BikeRow {
  id: string
  manufacturer: string | null
  model: string
  type: string | null
  cc: number | null
  is_main: boolean
  created_at: string
}

export interface ServiceItemRow {
  id: string
  bike_id: string
  kind: string
  name: string | null
  last_done_on: string | null
  last_done_km: number | null
  interval_km: number | null
  interval_months: number | null
}

export interface ReadingRow {
  bike_id: string
  km: number
  read_at: string
  source?: 'rider' | 'service'
}

/** A photo record; width and height null for a photo uploaded before sizes were stored (F7). */
export interface PhotoRow {
  id: string
  bike_id: string
  path: string
  position: number
  width?: number | null
  height?: number | null
}

export interface GarageServer {
  bikes: BikeRow[]
  photos: PhotoRow[]
  /** Every photo size the app saved later (PATCH on bike_photos), by photo id. */
  sizeSaves: { id: string; width: number; height: number }[]
  readings: ReadingRow[]
  items: ServiceItemRow[]
  files: Map<string, StoredFile>
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

const MAX_BIKE_PHOTO_BYTES = 1024 * 1024

function json(route: Route, status: number, body: unknown) {
  return route.fulfill({
    status,
    headers: CORS,
    contentType: 'application/json',
    body: JSON.stringify(body),
  })
}

/** One service item row for the seed. */
export function serviceItem(
  bikeId: string,
  kind: string,
  extra: Partial<ServiceItemRow> = {},
): ServiceItemRow {
  return {
    id: randomUUID(),
    bike_id: bikeId,
    kind,
    name: null,
    last_done_on: null,
    last_done_km: null,
    interval_km: null,
    interval_months: null,
    ...extra,
  }
}

/** YYYY-MM-DD in UTC, as the database's current_date. */
export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** A day plus whole months, as Postgres adds them (31 January + 1 month = 28 February). */
function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1 + months, 1))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  first.setUTCDate(Math.min(d, last))
  return isoDay(first)
}

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

/** One bike row for the seed. */
export function bike(model: string, extra: Partial<BikeRow> = {}): BikeRow {
  return {
    id: randomUUID(),
    manufacturer: null,
    model,
    type: null,
    cc: null,
    is_main: false,
    created_at: new Date().toISOString(),
    ...extra,
  }
}

export async function mockGarageServer(
  page: Page,
  seed: Partial<Pick<GarageServer, 'bikes' | 'readings' | 'items'>> = {},
): Promise<GarageServer> {
  const server: GarageServer = {
    bikes: [...(seed.bikes ?? [])],
    photos: [],
    sizeSaves: [],
    readings: [...(seed.readings ?? [])],
    items: [...(seed.items ?? [])],
    files: new Map(),
  }
  const ownPhoto = (bikeId: string) =>
    new RegExp(`^${RIDER.id}/${bikeId}/[0-9]{1,20}\\.(webp|jpg)$`)

  const view = (row: BikeRow) => ({
    ...row,
    bike_photos: server.photos
      .filter((p) => p.bike_id === row.id)
      .map(({ id, path, position, width, height }) => ({
        id,
        path,
        position,
        width: width ?? null,
        height: height ?? null,
      })),
    odometer_readings: server.readings
      .filter((r) => r.bike_id === row.id)
      .sort((a, b) => b.read_at.localeCompare(a.read_at))
      .slice(0, 1)
      .map(({ km, read_at }) => ({ km, read_at })),
  })

  const latestReading = (bikeId: string) =>
    server.readings
      .filter((r) => r.bike_id === bikeId)
      .sort((a, b) => b.read_at.localeCompare(a.read_at))[0]

  // public.bike_status(): what is due, the most urgent first.
  const status = (bikeId: string) => {
    const reading = latestReading(bikeId)
    const today = isoDay(new Date())
    const odometerCheck = !reading || Date.parse(reading.read_at) < Date.now() - 30 * 86_400_000
    const rank = (due: string | null) =>
      due === 'due' ? 0 : due === 'soon' ? 1 : due === 'ok' ? 2 : 3
    return server.items
      .filter((i) => i.bike_id === bikeId)
      .map((i) => {
        const dueKm =
          i.last_done_km !== null && i.interval_km !== null ? i.last_done_km + i.interval_km : null
        const dueOn =
          i.last_done_on !== null && i.interval_months !== null
            ? addMonths(i.last_done_on, i.interval_months)
            : null
        const kmLeft = dueKm !== null && reading ? dueKm - reading.km : null
        const daysLeft = dueOn !== null ? daysBetween(today, dueOn) : null
        const due =
          kmLeft === null && daysLeft === null
            ? null
            : (kmLeft !== null && kmLeft <= 0) || (daysLeft !== null && daysLeft <= 0)
              ? 'due'
              : (kmLeft !== null && kmLeft <= 500) || (daysLeft !== null && daysLeft <= 30)
                ? 'soon'
                : 'ok'
        return {
          item_id: i.id,
          kind: i.kind,
          name: i.name,
          estimated_km: reading?.km ?? null,
          due_km: dueKm,
          due_on: dueOn,
          km_left: kmLeft,
          days_left: daysLeft,
          due,
          odometer_check: odometerCheck,
        }
      })
      .sort(
        (a, b) =>
          rank(a.due) - rank(b.due) ||
          (a.days_left ?? Infinity) - (b.days_left ?? Infinity) ||
          (a.km_left ?? Infinity) - (b.km_left ?? Infinity),
      )
  }

  const promoteLatest = () => {
    if (server.bikes.length && !server.bikes.some((b) => b.is_main)) {
      const latest = [...server.bikes].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
      latest.is_main = true
    }
  }

  await page.route(`${FAKE_SUPABASE_URL}/**`, async (route) => {
    const request = route.request()
    const method = request.method()
    const { pathname, searchParams } = new URL(request.url())
    const isGarage =
      /^\/rest\/v1\/(bikes|bike_photos|bike_service_items|odometer_readings|rpc\/(set_main_bike|bike_status))$/.test(
        pathname,
      ) || pathname.includes('/bike-photos')
    if (!isGarage) return route.fallback()
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const one = (request.headers()['accept'] ?? '').includes('vnd.pgrst.object')
    const idParam = searchParams.get('id')?.replace(/^eq\./, '') ?? null

    // ---------- bikes ----------
    if (pathname === '/rest/v1/bikes') {
      if (method === 'GET') {
        const mainOnly = searchParams.get('is_main') === 'eq.true'
        const rows = server.bikes
          .filter((b) => !idParam || b.id === idParam)
          .filter((b) => !mainOnly || b.is_main)
          .sort(
            (a, b) =>
              Number(b.is_main) - Number(a.is_main) || b.created_at.localeCompare(a.created_at),
          )
          .map(view)
        return json(route, 200, one ? rows[0] : rows)
      }
      if (method === 'POST') {
        if (server.bikes.length >= 10) {
          return json(route, 400, { code: '22023', message: 'bike.too_many' })
        }
        const body = request.postDataJSON() as Partial<BikeRow>
        const row = bike(String(body.model), {
          manufacturer: body.manufacturer ?? null,
          type: body.type ?? null,
          cc: body.cc ?? null,
          is_main: server.bikes.length === 0,
        })
        server.bikes.push(row)
        return json(route, 201, one ? { id: row.id } : [{ id: row.id }])
      }
      if (method === 'PATCH') {
        const row = server.bikes.find((b) => b.id === idParam)
        if (row) Object.assign(row, request.postDataJSON() as Partial<BikeRow>)
        return route.fulfill({ status: 204, headers: CORS })
      }
      if (method === 'DELETE') {
        server.bikes = server.bikes.filter((b) => b.id !== idParam)
        server.photos = server.photos.filter((p) => p.bike_id !== idParam)
        server.readings = server.readings.filter((r) => r.bike_id !== idParam)
        server.items = server.items.filter((i) => i.bike_id !== idParam)
        promoteLatest()
        return route.fulfill({ status: 204, headers: CORS })
      }
    }
    if (pathname === '/rest/v1/rpc/set_main_bike' && method === 'POST') {
      const { bike: id } = request.postDataJSON() as { bike: string }
      const row = server.bikes.find((b) => b.id === id)
      if (!row) return json(route, 404, { code: 'P0002', message: 'bike.not_found' })
      if (row.is_main) return json(route, 200, false)
      server.bikes.forEach((b) => (b.is_main = b.id === id))
      return json(route, 200, true)
    }

    // ---------- readings and photo records ----------
    if (pathname === '/rest/v1/odometer_readings' && method === 'POST') {
      const body = request.postDataJSON() as Omit<ReadingRow, 'read_at'>
      server.readings.push({
        bike_id: body.bike_id,
        km: body.km,
        read_at: new Date().toISOString(),
        source: body.source ?? 'rider',
      })
      return route.fulfill({ status: 201, headers: CORS })
    }

    // ---------- service items ----------
    if (pathname === '/rest/v1/rpc/bike_status' && method === 'POST') {
      const { bike: id } = request.postDataJSON() as { bike: string }
      return json(route, 200, status(id))
    }
    if (pathname === '/rest/v1/bike_service_items') {
      const bikeParam = searchParams.get('bike_id')?.replace(/^eq\./, '') ?? null
      if (method === 'GET') {
        const rows = server.items
          .filter((i) => (!idParam || i.id === idParam) && (!bikeParam || i.bike_id === bikeParam))
          .map((i) => ({
            id: i.id,
            kind: i.kind,
            name: i.name,
            last_done_on: i.last_done_on,
            last_done_km: i.last_done_km,
            interval_km: i.interval_km,
            interval_months: i.interval_months,
          }))
        return json(route, 200, one ? (rows[0] ?? null) : rows)
      }
      if (method === 'POST') {
        const body = request.postDataJSON() as Omit<ServiceItemRow, 'id'>
        if (server.items.filter((i) => i.bike_id === body.bike_id).length >= 10) {
          return json(route, 400, { code: '22023', message: 'bike.too_many_service_items' })
        }
        server.items.push({ id: randomUUID(), ...body })
        return route.fulfill({ status: 201, headers: CORS })
      }
      if (method === 'PATCH') {
        const row = server.items.find((i) => i.id === idParam)
        if (row) Object.assign(row, request.postDataJSON() as Partial<ServiceItemRow>)
        return route.fulfill({ status: 204, headers: CORS })
      }
      if (method === 'DELETE') {
        server.items = server.items.filter((i) => i.id !== idParam)
        return route.fulfill({ status: 204, headers: CORS })
      }
    }
    if (pathname === '/rest/v1/bike_photos') {
      if (method === 'POST') {
        const body = request.postDataJSON() as Omit<PhotoRow, 'id'>
        const taken = server.photos.some(
          (p) => p.bike_id === body.bike_id && p.position === body.position,
        )
        const size = (value: unknown) =>
          value === undefined || value === null || (Number.isInteger(value) && Number(value) >= 1)
        if (
          !ownPhoto(body.bike_id).test(body.path) ||
          taken ||
          body.position > 5 ||
          !size(body.width) ||
          !size(body.height) ||
          (body.width == null) !== (body.height == null)
        ) {
          return json(route, 400, { code: '23514', message: 'violates check constraint' })
        }
        const row: PhotoRow = { id: randomUUID(), width: null, height: null, ...body }
        server.photos.push(row)
        return json(route, 201, one ? row : [row])
      }
      if (method === 'PATCH') {
        const body = request.postDataJSON() as { width: number; height: number }
        const row = server.photos.find((p) => p.id === idParam)
        if (row) {
          row.width = body.width
          row.height = body.height
          server.sizeSaves.push({ id: row.id, width: body.width, height: body.height })
        }
        return route.fulfill({ status: 204, headers: CORS })
      }
      if (method === 'DELETE') {
        server.photos = server.photos.filter((p) => p.id !== idParam)
        return route.fulfill({ status: 204, headers: CORS })
      }
    }

    // ---------- Storage ----------
    if (pathname === '/storage/v1/object/list/bike-photos' && method === 'POST') {
      const { prefix } = request.postDataJSON() as { prefix: string }
      const names = [...server.files.keys()]
        .filter((path) => path.startsWith(`${prefix}/`))
        .map((path) => ({ name: path.slice(prefix.length + 1), id: path }))
      return json(route, 200, names)
    }
    if (pathname === '/storage/v1/object/bike-photos' && method === 'DELETE') {
      const { prefixes } = request.postDataJSON() as { prefixes: string[] }
      const removed = prefixes.filter(
        (path) => path.startsWith(`${RIDER.id}/`) && server.files.delete(path),
      )
      return json(
        route,
        200,
        removed.map((name) => ({ name })),
      )
    }
    const object = /^\/storage\/v1\/object\/(?:authenticated\/)?bike-photos\/(.+)$/.exec(pathname)
    if (object) {
      const path = decodeURIComponent(object[1])
      if (method === 'GET') {
        const file = server.files.get(path)
        if (!file)
          return json(route, 400, {
            statusCode: '404',
            error: 'not_found',
            message: 'Object not found',
          })
        return route.fulfill({
          status: 200,
          headers: CORS,
          contentType: file.contentType,
          body: file.bytes,
        })
      }
      if (method === 'POST') {
        const file = uploadedFile(request)
        const bikeId = path.split('/')[1] ?? ''
        const owns = server.bikes.some((b) => b.id === bikeId)
        const inFolder = [...server.files.keys()].filter((p) =>
          p.startsWith(`${RIDER.id}/${bikeId}/`),
        )
        if (!owns || !ownPhoto(bikeId).test(path) || inFolder.length >= 7) {
          return json(route, 403, {
            statusCode: '403',
            error: 'Unauthorized',
            message: 'new row violates row-level security policy',
          })
        }
        if (file.bytes.length > MAX_BIKE_PHOTO_BYTES) {
          return json(route, 413, {
            statusCode: '413',
            error: 'Payload too large',
            message: 'The object exceeded the maximum allowed size',
          })
        }
        if (!['image/webp', 'image/jpeg'].includes(file.contentType)) {
          return json(route, 415, {
            statusCode: '415',
            error: 'invalid_mime_type',
            message: 'mime type not supported',
          })
        }
        server.files.set(path, file)
        return json(route, 200, { Key: `bike-photos/${path}`, Id: path })
      }
    }
    return route.fallback()
  })

  return server
}
