import type { Page } from '@playwright/test'
import type { RecordServer } from './recordMock'

/**
 * Goals and ride days (M8 task 6) answered inside the test like Supabase's functions. The rules:
 * supabase/tests/ride_goals.test.sql. The days come from the record server's history.
 */
export interface GoalsRow {
  week_km: number | null
  week_days: number | null
  day_km: number | null
  paused: boolean
  paused_until: string | null
}

export interface GoalsServer {
  goals: GoalsRow
  /** What set_my_goals was called with. */
  saves: GoalsRow[]
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

export async function mockGoalsServer(page: Page, record: RecordServer): Promise<GoalsServer> {
  const server: GoalsServer = {
    goals: { week_km: null, week_days: null, day_km: null, paused: false, paused_until: null },
    saves: [],
  }
  await page.route(/\/rest\/v1\/rpc\/(my_goals|set_my_goals|my_ride_days)$/, async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const json = (value: unknown) =>
      route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify(value),
      })
    const fn = new URL(request.url()).pathname.replace('/rest/v1/rpc/', '')
    if (fn === 'my_goals') return json([server.goals])
    if (fn === 'set_my_goals') {
      server.goals = request.postDataJSON() as GoalsRow
      server.saves.push(server.goals)
      return route.fulfill({ status: 204, headers: CORS })
    }
    const { from_on, to_on } = request.postDataJSON() as { from_on: string; to_on: string }
    const days = new Map<string, { rode_on: string; distance_m: number; rides: string[] }>()
    for (const ride of record.history) {
      const rode_on = ride.started_at.slice(0, 10)
      if (rode_on < from_on || rode_on > to_on) continue
      const day = days.get(rode_on) ?? { rode_on, distance_m: 0, rides: [] }
      day.distance_m += ride.distance_m
      day.rides.push(ride.id)
      days.set(rode_on, day)
    }
    return json([...days.values()])
  })
  return server
}
