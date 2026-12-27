import { ROUTE_KINDS, type RouteFields, type RouteKind } from '../../../lib/api/routes'
import { SUMMARY_MAX, TITLE_MAX } from '../quests/questFields'

/** What is wrong before saving, as the database would say (routes.sql). */
export type RouteFieldError = 'title' | 'summary'

const tooLong = (texts: RouteFields['title'], max: number) =>
  Object.values(texts).some((text) => (text ?? '').length > max)

export function routeError(fields: RouteFields): RouteFieldError | null {
  if (tooLong(fields.title, TITLE_MAX)) return 'title'
  if (tooLong(fields.summary, SUMMARY_MAX)) return 'summary'
  return null
}

/** A kind picked or unpicked, kept in the library's order, each once (as routes_guard keeps them). */
export function toggleKind(kinds: RouteKind[], kind: RouteKind): RouteKind[] {
  const picked = kinds.includes(kind) ? kinds.filter((k) => k !== kind) : [...kinds, kind]
  return ROUTE_KINDS.filter((k) => picked.includes(k))
}
