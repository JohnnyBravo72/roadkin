import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AvatarImage } from '../image/avatarImage'

// A fake Supabase client: records every call in order and answers with what the test sets.
const log: string[] = []
const storage = {
  list: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  download: vi.fn(),
}
const update = vi.fn()
const client = {
  rpc: vi.fn(),
  from: (table: string) => ({
    update: (values: Record<string, unknown>) => ({
      eq: (column: string, value: string) => {
        log.push(`update ${table} ${column}=${value}`)
        return update(values) as unknown
      },
    }),
  }),
  storage: { from: (bucket: string) => (log.push(`bucket ${bucket}`), storage) },
}
vi.mock('../supabase', () => ({ supabase: () => client }))

const api = await import('./profile')

const RIDER_ID = '00000000-0000-4000-8000-0000000000a1'
const OLD_PHOTO = `${RIDER_ID}/avatar-1764000000000.webp`
const ROW = {
  id: RIDER_ID,
  display_name: 'Mārtiņš',
  handle: 'martins.o',
  handle_changed_at: '2026-12-01T10:00:00Z',
  bikes_visibility: 'kin',
  avatar_path: OLD_PHOTO,
  profile_visibility: 'public',
  location_visibility: 'verified',
  quest_progress_visibility: 'everyone',
  findable_by: 'nobody',
  find_me_asked_at: '2026-12-02T09:00:00Z',
  age_confirmed_at: '2026-12-02T09:00:00Z',
}
const PROFILE = {
  id: RIDER_ID,
  displayName: 'Mārtiņš',
  handle: 'martins.o',
  handleChangedAt: '2026-12-01T10:00:00Z',
  avatarPath: OLD_PHOTO,
  profileVisibility: 'public',
  questProgressVisibility: 'everyone',
  findableBy: 'nobody',
  bikesVisibility: 'kin',
  ridesVisibility: 'nobody',
  hideRideEnds: true,
  findMeAskedAt: '2026-12-02T09:00:00Z',
  ageConfirmedAt: '2026-12-02T09:00:00Z',
  directMessages: true,
} as const
const FIELDS = { displayName: 'Mārtiņš Ozols' } as const
const IMAGE: AvatarImage = {
  blob: new Blob(['webp'], { type: 'image/webp' }),
  extension: 'webp',
}
const OK = { data: null, error: null }

beforeEach(() => {
  log.length = 0
  storage.list.mockReset().mockImplementation(async (folder: string) => {
    log.push(`list ${folder}`)
    return { data: [], error: null }
  })
  storage.upload.mockReset().mockImplementation(async (path: string) => {
    log.push(`upload ${path}`)
    return { data: { path }, error: null }
  })
  storage.remove.mockReset().mockImplementation(async (paths: string[]) => {
    log.push(`remove ${paths.join(',')}`)
    return OK
  })
  update.mockReset().mockResolvedValue(OK)
  client.rpc.mockReset()
})

const steps = () => log.filter((line) => !line.startsWith('bucket '))

describe('getMyProfile', () => {
  it('reads the whole profile through my_profile()', async () => {
    client.rpc.mockResolvedValue({ data: [ROW], error: null })
    expect(await api.getMyProfile()).toEqual({ ok: true, value: PROFILE })
    expect(client.rpc).toHaveBeenCalledWith('my_profile')
  })

  it('shows a setting R1 does not offer as the nearest one it does', async () => {
    client.rpc.mockResolvedValue({
      data: [{ ...ROW, quest_progress_visibility: 'verified', findable_by: 'someone' }],
      error: null,
    })
    expect(await api.getMyProfile()).toEqual({
      ok: true,
      value: { ...PROFILE, questProgressVisibility: 'kin', findableBy: 'link' },
    })
  })

  it('reports a failed request', async () => {
    client.rpc.mockResolvedValue({ data: null, error: { message: 'TypeError: Failed to fetch' } })
    expect(await api.getMyProfile()).toEqual({ ok: false, error: 'network' })
    client.rpc.mockResolvedValue({ data: null, error: { message: 'permission denied' } })
    expect(await api.getMyProfile()).toEqual({ ok: false, error: 'unknown' })
    client.rpc.mockResolvedValue({ data: [], error: null })
    expect(await api.getMyProfile()).toEqual({ ok: false, error: 'unknown' })
  })
})

describe('avatarPathFor', () => {
  it("gives every photo a new name in the rider's folder", () => {
    expect(api.avatarPathFor(RIDER_ID, IMAGE, 1764000000123)).toBe(
      `${RIDER_ID}/avatar-1764000000123.webp`,
    )
    expect(api.avatarPathFor(RIDER_ID, { ...IMAGE, extension: 'jpg' }, 5)).toBe(
      `${RIDER_ID}/avatar-5.jpg`,
    )
  })
})

describe('saveMyProfile', () => {
  it('keeping the photo saves the fields only', async () => {
    const result = await api.saveMyProfile(PROFILE, FIELDS, { kind: 'keep' })
    expect(result).toEqual({ ok: true, value: { ...PROFILE, ...FIELDS } })
    expect(update).toHaveBeenCalledWith({
      display_name: 'Mārtiņš Ozols',
      avatar_path: OLD_PHOTO,
    })
    expect(steps()).toEqual([`update profiles id=${RIDER_ID}`])
  })

  it('a new photo: clears leftovers, uploads, points the profile at it, then deletes the old one', async () => {
    const leftover = 'avatar-1764000000500.jpg'
    storage.list.mockImplementation(async (folder: string) => {
      log.push(`list ${folder}`)
      return { data: [{ name: 'avatar-1764000000000.webp' }, { name: leftover }], error: null }
    })
    const result = await api.saveMyProfile(PROFILE, FIELDS, { kind: 'new', image: IMAGE })

    expect(result.ok).toBe(true)
    const path = result.ok ? result.value.avatarPath : null
    expect(path).toMatch(new RegExp(`^${RIDER_ID}/avatar-\\d{13}\\.webp$`))
    expect(steps()).toEqual([
      `list ${RIDER_ID}`,
      `remove ${RIDER_ID}/${leftover}`,
      `upload ${path}`,
      `update profiles id=${RIDER_ID}`,
      `remove ${OLD_PHOTO}`,
    ])
    expect(storage.upload).toHaveBeenCalledWith(path, IMAGE.blob, {
      contentType: 'image/webp',
      cacheControl: '31536000',
      upsert: false,
    })
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ avatar_path: path }))
  })

  it('a photo Storage refuses: nothing else changes', async () => {
    storage.upload.mockResolvedValue({ data: null, error: { message: 'Payload too large' } })
    const result = await api.saveMyProfile(PROFILE, FIELDS, { kind: 'new', image: IMAGE })
    expect(result).toEqual({ ok: false, error: 'photoRefused' })
    expect(update).not.toHaveBeenCalled()
    expect(storage.remove).not.toHaveBeenCalled()
  })

  it('a new photo whose profile save fails is deleted again; the old photo stays', async () => {
    update.mockResolvedValue({ data: null, error: { message: 'TypeError: Failed to fetch' } })
    const result = await api.saveMyProfile(PROFILE, FIELDS, { kind: 'new', image: IMAGE })
    expect(result).toEqual({ ok: false, error: 'network' })
    const uploaded = storage.upload.mock.calls[0][0] as string
    expect(steps().slice(-1)).toEqual([`remove ${uploaded}`])
    expect(storage.remove).not.toHaveBeenCalledWith([OLD_PHOTO])
  })

  it('removing the photo empties the profile first, then deletes the file', async () => {
    const result = await api.saveMyProfile(PROFILE, FIELDS, { kind: 'remove' })
    expect(result).toEqual({ ok: true, value: { ...PROFILE, ...FIELDS, avatarPath: null } })
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ avatar_path: null }))
    expect(steps()).toEqual([`update profiles id=${RIDER_ID}`, `remove ${OLD_PHOTO}`])
  })

  it('a photo that could not be deleted does not fail the save (it goes before the next upload)', async () => {
    storage.remove.mockRejectedValue(new TypeError('Failed to fetch'))
    const result = await api.saveMyProfile(PROFILE, FIELDS, { kind: 'remove' })
    expect(result.ok).toBe(true)
  })
})

describe('savePrivacy', () => {
  it('saves only the settings it is given, each in its own column', async () => {
    expect(await api.savePrivacy(RIDER_ID, { findableBy: 'everyone' })).toEqual({
      ok: true,
      value: undefined,
    })
    expect(update).toHaveBeenLastCalledWith({ findable_by: 'everyone' })
    await api.savePrivacy(RIDER_ID, {
      profileVisibility: 'private',
      questProgressVisibility: 'nobody',
    })
    expect(update).toHaveBeenLastCalledWith({
      profile_visibility: 'private',
      quest_progress_visibility: 'nobody',
    })
    expect(steps()).toEqual([`update profiles id=${RIDER_ID}`, `update profiles id=${RIDER_ID}`])
  })

  it('reports a failed save', async () => {
    update.mockResolvedValue({ data: null, error: { message: 'TypeError: Failed to fetch' } })
    expect(await api.savePrivacy(RIDER_ID, { findableBy: 'link' })).toEqual({
      ok: false,
      error: 'network',
    })
  })
})

describe('setHandle', () => {
  it('returns the handle as the database saved it', async () => {
    client.rpc.mockResolvedValue({ data: 'martins.o', error: null })
    expect(await api.setHandle('@Martins.O')).toEqual({ ok: true, value: 'martins.o' })
    expect(client.rpc).toHaveBeenCalledWith('set_handle', { handle: '@Martins.O' })
  })

  it("turns the database's refusals into messages", async () => {
    for (const [code, key] of [
      ['profile.handle_format', 'handleFormat'],
      ['profile.handle_reserved', 'handleReserved'],
      ['profile.handle_too_soon', 'handleTooSoon'],
      ['profile.handle_taken', 'handleTaken'],
    ]) {
      client.rpc.mockResolvedValue({ data: null, error: { code: '22023', message: code } })
      expect(await api.setHandle('roadie')).toEqual({ ok: false, error: key })
    }
    client.rpc.mockResolvedValue({ data: null, error: { message: 'TypeError: Failed to fetch' } })
    expect(await api.setHandle('roadie')).toEqual({ ok: false, error: 'network' })
  })
})

describe('answerFindMe', () => {
  it('sends yes or no and returns Who can find me as saved', async () => {
    client.rpc.mockResolvedValueOnce({ data: 'everyone', error: null })
    expect(await api.answerFindMe(true)).toEqual({ ok: true, value: 'everyone' })
    expect(client.rpc).toHaveBeenLastCalledWith('answer_find_me', { find_me: true })

    client.rpc.mockResolvedValueOnce({ data: 'nobody', error: null })
    expect(await api.answerFindMe(false)).toEqual({ ok: true, value: 'nobody' })
    expect(client.rpc).toHaveBeenLastCalledWith('answer_find_me', { find_me: false })
  })

  it('tells a lost connection from other errors', async () => {
    client.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'TypeError: Failed to fetch' },
    })
    expect(await api.answerFindMe(true)).toEqual({ ok: false, error: 'network' })
    client.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: '42501', message: 'sign in first' },
    })
    expect(await api.answerFindMe(false)).toEqual({ ok: false, error: 'unknown' })
  })
})

describe('avatarUrl', () => {
  it("loads a photo once per name, with the rider's session", async () => {
    storage.download.mockResolvedValue({ data: new Blob(['x']), error: null })
    const path = `${RIDER_ID}/avatar-1.webp`
    const first = await api.avatarUrl(path)
    expect(first).toMatch(/^blob:/)
    expect(await api.avatarUrl(path)).toBe(first)
    expect(storage.download).toHaveBeenCalledTimes(1)
  })

  it('tries a photo that did not load again next time', async () => {
    storage.download.mockResolvedValueOnce({ data: null, error: { message: 'Object not found' } })
    const path = `${RIDER_ID}/avatar-2.webp`
    expect(await api.avatarUrl(path)).toBeNull()
    storage.download.mockResolvedValueOnce({ data: new Blob(['x']), error: null })
    expect(await api.avatarUrl(path)).toMatch(/^blob:/)
  })
})
