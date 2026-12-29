/**
 * What the app has loaded, kept so a screen shows it at once and refreshes it quietly (project
 * owner, 29 Dec 2026; docs/ARCHITECTURE.md §6, Kept on the phone):
 * - `public`: what anyone may read (quests, routes, partners). On the phone, also after sign-out.
 * - `mine`: the rider's own (quests under way). On the phone until they sign out.
 * - `visit`: anything else. Only in memory, until the app closes or the rider signs out.
 *
 * Nothing here is a source of truth: every screen still asks again when it opens.
 */
export type KeptScope = 'public' | 'mine' | 'visit'

export const KEPT_PREFIX = 'roadkin.kept:'
/** localStorage holds about 5 MB for the whole app; these stay well inside it. */
export const KEPT_MAX_CHARS = 1_500_000
const ENTRY_MAX_CHARS = 300_000

interface Stored {
  /** The app's version: another version may expect another shape, so it loads again instead. */
  version: string
  scope: KeptScope
  at: number
  value: unknown
}

const memory = new Map<string, { scope: KeptScope; value: unknown }>()
const listeners = new Set<() => void>()
/** Goes up when the rider's own things are forgotten: an answer asked for before is dropped. */
let rider = 0

export const keptRider = () => rider

export function onKept(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const tell = () => listeners.forEach((listener) => listener())

function parse(raw: string | null): Stored | null {
  if (!raw) return null
  try {
    const stored = JSON.parse(raw) as Partial<Stored> | null
    return stored && typeof stored.at === 'number' && 'value' in stored ? (stored as Stored) : null
  } catch {
    return null
  }
}

/** The names of everything kept on the phone; none when storage is unavailable. */
function storedNames(): string[] {
  try {
    return Object.keys(localStorage).filter((name) => name.startsWith(KEPT_PREFIX))
  } catch {
    return []
  }
}

function removeStored(name: string) {
  try {
    localStorage.removeItem(name)
  } catch {
    // Unavailable storage kept nothing.
  }
}

/** The last loaded value; undefined when there is none. The same object until it changes. */
export function peekKept<T>(key: string): T | undefined {
  const known = memory.get(key)
  if (known) return known.value as T
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEPT_PREFIX + key)
  } catch {
    return undefined
  }
  const stored = parse(raw)
  if (!stored || stored.version !== __APP_VERSION__) return undefined
  memory.set(key, { scope: stored.scope, value: stored.value })
  return stored.value as T
}

function store(name: string, text: string) {
  // The oldest go first when it gets too much.
  const others = storedNames()
    .filter((other) => other !== name)
    .map((other) => {
      const raw = localStorage.getItem(other)
      return { other, size: raw?.length ?? 0, at: parse(raw)?.at ?? 0 }
    })
    .sort((a, b) => a.at - b.at)
  let total = text.length + others.reduce((sum, { size }) => sum + size, 0)
  for (const { other, size } of others) {
    if (total <= KEPT_MAX_CHARS) break
    localStorage.removeItem(other)
    total -= size
  }
  localStorage.setItem(name, text)
}

/** Keeps a value just loaded. Screens hear about it only when it really changed. */
export function putKept(key: string, scope: KeptScope, value: unknown): void {
  const text = JSON.stringify(value) ?? 'null'
  const before = memory.get(key)
  const changed = !before || JSON.stringify(before.value) !== text
  memory.set(key, { scope, value: changed ? value : before.value })
  const name = KEPT_PREFIX + key
  if (scope === 'visit' || text.length > ENTRY_MAX_CHARS) {
    removeStored(name)
  } else {
    try {
      const stored = { version: __APP_VERSION__, scope, at: Date.now(), value } satisfies Stored
      store(name, JSON.stringify(stored))
    } catch {
      // Storage full or unavailable: kept until the app closes. An older value must not come back.
      removeStored(name)
    }
  }
  if (changed) tell()
}

/** Signed out, or another rider: only what anyone may read stays. */
export function forgetMine(): void {
  rider += 1
  for (const [key, { scope }] of memory) if (scope !== 'public') memory.delete(key)
  for (const name of storedNames()) {
    let raw: string | null = null
    try {
      raw = localStorage.getItem(name)
    } catch {
      // As unreadable as an unknown one: it goes.
    }
    if (parse(raw)?.scope !== 'public') removeStored(name)
  }
  tell()
}

/** For tests: as after a restart of the app (the phone keeps what it keeps). */
export function restartKeptForTests(): void {
  memory.clear()
  tell()
}
