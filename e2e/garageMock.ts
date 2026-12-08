import { randomUUID } from 'node:crypto'
import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'
import { uploadedFile, type StoredFile } from './profileMock'
import { RIDER } from './supabaseMock'

/**
 * The Garage (M4) answered inside the test like Supabase's REST and Storage APIs, with the rules
 * of supabase/migrations/*_bikes.sql: the first bike is Main, set_main_bike() moves it, deleting
 * the main bike makes the latest added one Main, 10 bikes and 6 photos a bike at most, photos only
 * as <rider id>/<bike id>/<milliseconds>.webp|.jpg in bike-photos, 1 MB, WebP or JPEG. Register
 * after mockSupabaseAuth (and mockProfileServer): it answers only the Garage's tables.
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

export interface GarageServer {
  bikes: BikeRow[]
  photos: { id: string; bike_id: string; path: string; position: number }[]
  readings: { bike_id: string; km: number; read_at: string }[]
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
  seed: Partial<Pick<GarageServer, 'bikes' | 'readings'>> = {},
): Promise<GarageServer> {
  const server: GarageServer = {
    bikes: [...(seed.bikes ?? [])],
    photos: [],
    readings: [...(seed.readings ?? [])],
    files: new Map(),
  }
  const ownPhoto = (bikeId: string) =>
    new RegExp(`^${RIDER.id}/${bikeId}/[0-9]{1,20}\\.(webp|jpg)$`)

  const view = (row: BikeRow) => ({
    ...row,
    bike_photos: server.photos
      .filter((p) => p.bike_id === row.id)
      .map(({ id, path, position }) => ({ id, path, position })),
    odometer_readings: server.readings
      .filter((r) => r.bike_id === row.id)
      .sort((a, b) => b.read_at.localeCompare(a.read_at))
      .slice(0, 1)
      .map(({ km, read_at }) => ({ km, read_at })),
  })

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
      /^\/rest\/v1\/(bikes|bike_photos|odometer_readings|rpc\/set_main_bike)$/.test(pathname) ||
      pathname.includes('/bike-photos')
    if (!isGarage) return route.fallback()
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const one = (request.headers()['accept'] ?? '').includes('vnd.pgrst.object')
    const idParam = searchParams.get('id')?.replace(/^eq\./, '') ?? null

    // ---------- bikes ----------
    if (pathname === '/rest/v1/bikes') {
      if (method === 'GET') {
        const rows = server.bikes
          .filter((b) => !idParam || b.id === idParam)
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
      const body = request.postDataJSON() as { bike_id: string; km: number }
      server.readings.push({
        bike_id: body.bike_id,
        km: body.km,
        read_at: new Date().toISOString(),
      })
      return route.fulfill({ status: 201, headers: CORS })
    }
    if (pathname === '/rest/v1/bike_photos') {
      if (method === 'POST') {
        const body = request.postDataJSON() as { bike_id: string; path: string; position: number }
        const taken = server.photos.some(
          (p) => p.bike_id === body.bike_id && p.position === body.position,
        )
        if (!ownPhoto(body.bike_id).test(body.path) || taken || body.position > 5) {
          return json(route, 400, { code: '23514', message: 'violates check constraint' })
        }
        const row = { id: randomUUID(), ...body }
        server.photos.push(row)
        return json(route, 201, one ? row : [row])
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
