import type { Page, Route } from '@playwright/test'
import { categoryRows, type CategoryRow } from './categoriesFixture'
import { FAKE_SUPABASE_URL } from './fakeSupabase'
import type { QuestRow } from './questsMock'

/**
 * Pitstop's reads (M12 task 2), answered inside the test: published partners with their places
 * (the table's rules, and the app's own status filter, which the test can check), a partner's
 * quests, and, when given, OpenStreetMap place files in place of public/places/. Works signed out
 * too: Pitstop is readable without an account (D32).
 */
export interface PartnerRow {
  id: string
  category: string
  name: string
  description: Record<string, string>
  logo_path: string | null
  website: string | null
  phone: string | null
  email: string | null
  languages: string[]
  status: 'draft' | 'published' | 'hidden'
  updated_at: string
  cover_path: string | null
  photo_paths: string[]
  sponsored: boolean
  partner_locations: {
    id: string
    partner_id: string
    name: Record<string, string> | null
    address: string
    lat: number
    lng: number
    opening_hours: Record<string, [string, string][]> | null
  }[]
}

export type PlaceFiles = Partial<
  Record<'fuel' | 'view' | 'eat' | 'stay' | 'shop' | 'service' | 'rent', OsmFixture[]>
>

export interface OsmFixture {
  id: string
  name: string
  lng: number
  lat: number
  phone?: string
  website?: string
  opening_hours?: string
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

export interface PitstopServer {
  /** The query strings of the partner reads, to check what the app asked for. */
  partnerQueries: string[]
  /** Make the next partner reads fail (500), or work again. */
  failPartners: (fail: boolean) => void
}

export async function mockPitstop(
  page: Page,
  partners: PartnerRow[] = [],
  {
    places,
    quests = [],
    categories = categoryRows(),
  }: {
    categories?: CategoryRow[]
    places?: PlaceFiles
    quests?: (QuestRow & { partner_id?: string })[]
  } = {},
): Promise<PitstopServer> {
  const server: PitstopServer = { partnerQueries: [], failPartners: () => {} }
  // Top is on the same screen: empty, unless the test calls mockTop after this.
  await mockTop(page, {})
  let failing = false
  server.failPartners = (fail) => {
    failing = fail
  }
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({
      status,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })

  await page.route(/\/rest\/v1\/partner_categories\?.*$/, async (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    // As the table's rule for riders: never a hidden one.
    const shown = categories.filter((category) => !category.hidden)
    return json(
      route,
      shown.sort((a, b) => a.position - b.position),
    )
  })
  await page.route(/\/rest\/v1\/partners\?.*$/, async (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const url = new URL(request.url())
    server.partnerQueries.push(url.search)
    if (failing) return json(route, { message: 'down' }, 500)
    const id = url.searchParams.get('id')?.replace(/^eq\./, '')
    // As the table's rules for a rider or visitor: published partners only.
    const rows = partners.filter((p) => p.status === 'published' && (!id || p.id === id))
    return json(route, rows)
  })

  await page.route(/\/rest\/v1\/quests\?.*partner_id=.*$/, async (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const partnerId = new URL(request.url()).searchParams.get('partner_id')?.replace(/^eq\./, '')
    return json(
      route,
      quests.filter((q) => q.status === 'published' && q.partner_id === partnerId),
    )
  })

  if (places) {
    const file = (features: OsmFixture[], kind: string) => ({
      type: 'FeatureCollection',
      attribution: '© OpenStreetMap contributors',
      copyright: 'https://www.openstreetmap.org/copyright',
      license: 'Open Database License (ODbL) 1.0, https://opendatacommons.org/licenses/odbl/1-0/',
      generated: '2026-12-25',
      features: features.map(({ id, lng, lat, ...properties }) => ({
        type: 'Feature',
        id,
        geometry: { type: 'Point', coordinates: [lng, lat] },
        properties: { kind, ...properties },
      })),
    })
    const kinds = ['fuel', 'view', 'eat', 'stay', 'shop', 'service', 'rent'] as const
    await page.route(/\/places\/index\.json$/, (route) =>
      json(route, {
        attribution: '© OpenStreetMap contributors',
        generated: '2026-12-25',
        counts: Object.fromEntries(kinds.map((kind) => [kind, places[kind]?.length ?? 0])),
      }),
    )
    await page.route(/\/places\/(\w+)\.geojson$/, (route) => {
      const kind = /\/places\/(\w+)\.geojson$/.exec(route.request().url())?.[1] ?? ''
      return json(route, file(places[kind as keyof PlaceFiles] ?? [], kind))
    })
  }
  return server
}

/** A published partner in a category, with one place in Riga. */
export function partner(
  extra: Partial<PartnerRow> & Pick<PartnerRow, 'id' | 'category' | 'name'>,
): PartnerRow {
  return {
    description: { en: 'Rooms for riders, a covered place for bikes.', lv: 'Istabas braucējiem.' },
    logo_path: null,
    website: 'https://ozoli.example',
    phone: '+371 2000 0001',
    email: null,
    languages: ['lv', 'en'],
    status: 'published',
    updated_at: '2026-12-20T10:00:00Z',
    cover_path: null,
    photo_paths: [],
    sponsored: false,
    partner_locations: [
      {
        id: `${extra.id}-place`,
        partner_id: extra.id,
        name: null,
        address: 'Brīvības iela 1, Rīga',
        lat: 56.9496,
        lng: 24.1052,
        opening_hours: { mon: [['09:00', '18:00']], sat: [['10:00', '14:00']] },
      },
    ],
    ...extra,
  }
}

/** Pitstop › Top (M12 task 2, part 2, and task 4): the lists as the database's functions answer them. */
export async function mockTop(
  page: Page,
  {
    quests = [],
    bikers = [],
    routes = [],
  }: {
    routes?: { place: number; route_id: string; title: Record<string, string>; saves: number }[]
    quests?: {
      place: number
      quest_id: string
      title: Record<string, string>
      kind: string
      completions: number
    }[]
    bikers?: {
      place: number
      rider_id: string
      display_name: string | null
      avatar_path: string | null
      quests: number
      me: boolean
    }[]
  },
) {
  const answer = (body: unknown) => async (route: Route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    return route.fulfill({
      status: 200,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })
  }
  await page.route(/\/rest\/v1\/rpc\/top_quests$/, answer(quests))
  await page.route(/\/rest\/v1\/rpc\/top_bikers$/, answer(bikers))
  await page.route(/\/rest\/v1\/rpc\/top_routes$/, answer(routes))
}
