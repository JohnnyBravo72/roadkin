import { supabase } from '../supabase'

/**
 * Cover pictures kept on the phone (project owner, 29 Dec 2026): quests, routes, categories and
 * partners, all from the public bucket partner-media, so nothing here is anybody's own. Shown at
 * once from the phone; at most 30 MB, the oldest removed first. A new picture always has a new
 * name, so a kept one is never out of date.
 */
export const COVER_CACHE = 'roadkin-covers'
export const COVERS_MAX_BYTES = 30 * 1024 * 1024
const BUCKET = 'partner-media'
const SIZE_HEADER = 'x-bytes'

/** `small`: up to half the screen's width; `large`: the whole width; a `logo` has one size only. */
export type CoverSize = 'small' | 'large' | 'logo'

export interface ShownCover {
  url: string
  /** Just downloaded: it fades in. From the phone it is simply there. */
  fresh: boolean
}

/** Next to a picture <milliseconds>.webp, its small copy is named one millisecond later. */
export function smallCoverPath(path: string): string | null {
  const parts = /^(.*\/)(\d{13})(\.\w+)$/.exec(path)
  return parts ? `${parts[1]}${Number(parts[2]) + 1}${parts[3]}` : null
}

/** Every file of these pictures, to delete them; one that isn't there does no harm. */
export function coverFiles(...paths: (string | null)[]): string[] {
  return paths.flatMap((path) => {
    if (!path) return []
    const small = smallCoverPath(path)
    return small ? [path, small] : [path]
  })
}

/** This visit's pictures: name and size to an address an <img> can show. */
const shown = new Map<string, string>()
const loading = new Map<string, Promise<ShownCover | null>>()
const idOf = (path: string, size: CoverSize) => `${size}:${path}`

// The cache's own name for a picture; never fetched, Cache Storage only needs an address.
const keyFor = (id: string) =>
  new URL(`/__roadkin/cover/${encodeURIComponent(id)}`, location.origin).href
const idFrom = (url: string) => decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '')

async function openCache(): Promise<Cache | null> {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(COVER_CACHE)
  } catch {
    return null
  }
}

async function keep(id: string, blob: Blob): Promise<void> {
  const cache = await openCache()
  if (!cache) return
  try {
    await cache.put(
      keyFor(id),
      new Response(blob, {
        headers: { 'content-type': blob.type, [SIZE_HEADER]: String(blob.size) },
      }),
    )
    // In the order they were kept, the oldest first.
    const kept = await Promise.all(
      (await cache.keys()).map(async (request) => ({
        request,
        bytes: Number((await cache.match(request))?.headers.get(SIZE_HEADER) ?? 0),
      })),
    )
    let total = kept.reduce((sum, { bytes }) => sum + bytes, 0)
    for (const { request, bytes } of kept) {
      if (total <= COVERS_MAX_BYTES) break
      await cache.delete(request)
      total -= bytes
    }
  } catch {
    // Not kept: downloaded again next time.
  }
}

async function readKept(id: string): Promise<Blob | null> {
  try {
    const response = await (await openCache())?.match(keyFor(id))
    return response ? await response.blob() : null
  } catch {
    return null
  }
}

function show(id: string, blob: Blob): string {
  const known = shown.get(id)
  if (known) return known
  const url = URL.createObjectURL(blob)
  shown.set(id, url)
  return url
}

async function download(path: string): Promise<Blob | null> {
  try {
    const { publicUrl } = supabase().storage.from(BUCKET).getPublicUrl(path).data
    const response = await fetch(publicUrl)
    return response.ok ? await response.blob() : null
  } catch {
    return null
  }
}

/** The picture if this visit has it already, in this size or, meanwhile, the other. */
export function coverNow(path: string, size: CoverSize): { url: string; exact: boolean } | null {
  const exact = shown.get(idOf(path, size))
  if (exact) return { url: exact, exact: true }
  if (size === 'logo') return null
  const other = shown.get(idOf(path, size === 'small' ? 'large' : 'small'))
  return other ? { url: other, exact: size === 'small' } : null
}

/** The picture from this visit, else the phone, else downloaded and kept; null when it can't be. */
export function loadCover(path: string, size: CoverSize): Promise<ShownCover | null> {
  const id = idOf(path, size)
  const ready = shown.get(id)
  if (ready) return Promise.resolve({ url: ready, fresh: false })
  const waiting = loading.get(id)
  if (waiting) return waiting
  const work = (async () => {
    const kept = await readKept(id)
    if (kept) return { url: show(id, kept), fresh: false }
    const small = size === 'small' ? smallCoverPath(path) : null
    // Pictures from before there were small copies have only the one.
    const blob = (small ? await download(small) : null) ?? (await download(path))
    if (!blob) return null
    void keep(id, blob)
    return { url: show(id, blob), fresh: true }
  })().finally(() => loading.delete(id))
  loading.set(id, work)
  return work
}

/** At the app's start: the pictures kept last are ready before a screen asks for them. */
export async function warmCovers(most = 40): Promise<void> {
  const cache = await openCache()
  if (!cache) return
  try {
    const last = (await cache.keys()).slice(-most)
    await Promise.all(
      last.map(async (request) => {
        const blob = await (await cache.match(request))?.blob()
        if (blob) show(idFrom(request.url), blob)
      }),
    )
  } catch {
    // They load when a screen asks for them.
  }
}

/** For tests: as after a restart of the app. */
export function restartCoversForTests(): void {
  shown.clear()
  loading.clear()
}
