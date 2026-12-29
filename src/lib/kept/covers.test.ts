import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  coverFiles,
  coverNow,
  COVERS_MAX_BYTES,
  loadCover,
  restartCoversForTests,
  smallCoverPath,
  warmCovers,
} from './covers'

vi.mock('../supabase', () => ({
  hasSupabaseConfig: () => false,
  supabase: () => ({
    storage: {
      from: () => ({
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://x.test/${path}` } }),
      }),
    },
  }),
}))

const PATH = 'quests/q/1766999999999.webp'
const SMALL = 'quests/q/1767000000000.webp'

/** Cache Storage in memory, in the order things were put (jsdom has none). */
function fakeCache() {
  const files = new Map<string, Response>()
  return {
    files,
    cache: {
      match: async (key: string | Request) =>
        files.get(typeof key === 'string' ? key : key.url)?.clone(),
      put: async (key: string, response: Response) => void files.set(key, response),
      delete: async (key: string | Request) =>
        files.delete(typeof key === 'string' ? key : key.url),
      keys: async () => [...files.keys()].map((url) => ({ url }) as Request),
    },
  }
}

let kept: ReturnType<typeof fakeCache>
const online = (sizes: Record<string, number>) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const size = sizes[url.replace('https://x.test/', '')]
      return size === undefined
        ? new Response(null, { status: 404 })
        : new Response(new Uint8Array(size), { headers: { 'content-type': 'image/webp' } })
    }),
  )

beforeEach(() => {
  restartCoversForTests()
  kept = fakeCache()
  vi.stubGlobal('caches', { open: async () => kept.cache })
  return () => vi.unstubAllGlobals()
})

describe('covers', () => {
  it('names the small copy one millisecond later, and deletes both', () => {
    expect(smallCoverPath(PATH)).toBe(SMALL)
    expect(smallCoverPath('odd.webp')).toBeNull()
    expect(coverFiles(PATH, null)).toEqual([PATH, SMALL])
  })

  it('loads the size asked for, once, and has it from the phone after a restart', async () => {
    online({ [PATH]: 100, [SMALL]: 10 })
    const [one, two] = await Promise.all([loadCover(PATH, 'small'), loadCover(PATH, 'small')])
    expect(one).toEqual(two)
    expect(one?.fresh).toBe(true)
    expect(vi.mocked(fetch).mock.calls).toEqual([[`https://x.test/${SMALL}`]])
    await vi.waitFor(() => expect(kept.files.size).toBe(1))
    restartCoversForTests()
    online({})
    expect((await loadCover(PATH, 'small'))?.fresh).toBe(false)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('takes the large one where there is no small copy yet', async () => {
    online({ [PATH]: 100 })
    expect((await loadCover(PATH, 'small'))?.fresh).toBe(true)
  })

  it('shows the small one while the large one is on its way', async () => {
    online({ [PATH]: 100, [SMALL]: 10 })
    const small = await loadCover(PATH, 'small')
    expect(coverNow(PATH, 'large')).toEqual({ url: small?.url, exact: false })
  })

  it('is ready before a screen asks, after warming', async () => {
    online({ [PATH]: 100 })
    await loadCover(PATH, 'large')
    await vi.waitFor(() => expect(kept.files.size).toBe(1))
    restartCoversForTests()
    await warmCovers()
    expect(coverNow(PATH, 'large')?.exact).toBe(true)
  })

  it('answers nothing without a network, and asks again next time', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    expect(await loadCover(PATH, 'large')).toBeNull()
    online({ [PATH]: 100 })
    expect(await loadCover(PATH, 'large')).not.toBeNull()
  })

  it('keeps at most 30 MB, removing the oldest first', async () => {
    const third = Math.ceil(COVERS_MAX_BYTES / 3)
    const paths = [1, 2, 3, 4].map((n) => `quests/q/176699999999${n}.webp`)
    online(Object.fromEntries(paths.map((path) => [path, third])))
    for (const path of paths) {
      await loadCover(path, 'large')
      await vi.waitFor(() =>
        expect([...kept.files.keys()].map((url) => decodeURIComponent(url)).join()).toContain(path),
      )
    }
    await vi.waitFor(() => {
      const names = [...kept.files.keys()].map((url) => decodeURIComponent(url)).join()
      expect(names).toContain(paths[3])
      expect(names).not.toContain(paths[0])
    })
  })
})
