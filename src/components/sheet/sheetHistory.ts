/**
 * An open bottom sheet has its own history entry (same address) so that the browser back button
 * and the Android back gesture close the sheet instead of leaving the screen. The entry is
 * marked with the sheet's id in the location state.
 */
const SHEET_KEY = 'sheet'

/** The id of the sheet this history entry belongs to, if any. */
export function sheetIdOf(state: unknown): string | undefined {
  if (typeof state !== 'object' || state === null) return undefined
  const id = (state as Record<string, unknown>)[SHEET_KEY]
  return typeof id === 'string' ? id : undefined
}

/** Location state for a sheet's entry: the screen's own state, marked with the sheet id. */
export function withSheetId(state: unknown, id: string): Record<string, unknown> {
  const base = typeof state === 'object' && state !== null ? (state as Record<string, unknown>) : {}
  // A slide hint from the screen's own navigation does not apply to the sheet's entry.
  return { ...base, navDirection: undefined, [SHEET_KEY]: id }
}
