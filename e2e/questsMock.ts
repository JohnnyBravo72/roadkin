import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'

/**
 * The Quest tab's reads (M9 task 4), answered inside the test like PostgREST would: published
 * quests of a kind with their theme or partner and checkpoints, and one quest with its route and
 * numbered checkpoints. Register after mockSupabaseAuth.
 */
export interface QuestRow {
  id: string
  kind: 'thematic' | 'partner'
  status: 'draft' | 'published' | 'archived'
  title: Record<string, string>
  summary: Record<string, string>
  difficulty: string
  beginner_friendly: boolean
  points: number
  route_km: number | null
  cover_path: string | null
  available_from: string | null
  available_until: string | null
  in_order: boolean
  route_line: [number, number][] | null
  quest_themes: { name: Record<string, string>; icon: string } | null
  partners: { name: string } | null
  quest_checkpoints: Record<string, unknown>[]
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

export async function mockQuestsServer(
  page: Page,
  quests: QuestRow[],
  /** Read as an admin, who sees drafts too. */
  { admin = false } = {},
) {
  const json = (route: Route, body: unknown) =>
    route.fulfill({
      status: 200,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })
  await page.route(/\/rest\/v1\/quests\?.*$/, async (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const params = new URL(request.url()).searchParams
    const eq = (key: string) => params.get(key)?.replace(/^eq\./, '')
    // As the table's rules: riders read published quests only.
    const rows = quests.filter(
      (quest) =>
        (admin || quest.status === 'published') &&
        (!eq('kind') || quest.kind === eq('kind')) &&
        (!eq('id') || quest.id === eq('id')),
    )
    return json(route, rows)
  })
  // The rider's progress (M10 task 2): none yet, unless a test registers mockCheckinServer after this.
  await page.route(/\/rest\/v1\/(quest_runs|checkins)\?.*$/, async (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const one = (request.headers()['accept'] ?? '').includes('vnd.pgrst.object')
    return json(route, one ? null : [])
  })
}

/** A published thematic quest on the coast north of Riga, with three checkpoints. */
export function coastQuest(extra: Partial<QuestRow> = {}): QuestRow {
  const checkpoint = (position: number, name: string, rule: string, lng: number, lat: number) => ({
    id: `cp-${position}`,
    quest_id: 'q-coast',
    position,
    name: { en: name, lv: name },
    hint: position === 1 ? { en: 'By the river mouth', lv: 'Pie upes grīvas' } : null,
    photo_rule: { en: rule, lv: rule },
    lat,
    lng,
    radius_m: 200,
  })
  return {
    id: 'q-coast',
    kind: 'thematic',
    status: 'published',
    title: { en: 'Lighthouses of the gulf', lv: 'Līča bākas' },
    summary: {
      en: 'Three lighthouses along the coast road.',
      lv: 'Trīs bākas gar piekrastes ceļu.',
    },
    difficulty: 'easy',
    beginner_friendly: true,
    points: 150,
    route_km: 82.4,
    cover_path: null,
    available_from: null,
    available_until: null,
    in_order: false,
    route_line: [
      [24.03, 57.06],
      [24.39, 57.26],
      [24.36, 57.75],
    ],
    quest_themes: { name: { en: 'Coast', lv: 'Piekraste' }, icon: 'wave' },
    partners: null,
    quest_checkpoints: [
      checkpoint(1, 'Daugavgrīva', 'Your bike with the lighthouse', 24.03, 57.06),
      checkpoint(2, 'Saulkrasti', 'The white dune', 24.39, 57.26),
      checkpoint(3, 'Salacgrīva', 'The harbour', 24.36, 57.75),
    ],
    ...extra,
  }
}
