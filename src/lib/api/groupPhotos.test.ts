import { beforeEach, describe, expect, it, vi } from 'vitest'

// A fake Supabase client: functions and the group-photos bucket.
const bucket = vi.hoisted(() => ({
  list: vi.fn(),
  remove: vi.fn(),
  upload: vi.fn(),
  download: vi.fn(),
}))
const client = { rpc: vi.fn(), storage: { from: vi.fn(() => bucket) } }
vi.mock('../supabase', () => ({ supabase: () => client }))

const api = await import('./groupPhotos')

const image = { blob: new Blob(['x'], { type: 'image/webp' }), extension: 'webp' as const }
const RIDER = 'r1'

beforeEach(() => {
  client.rpc.mockReset().mockResolvedValue({ data: 'done', error: null })
  bucket.list.mockReset().mockResolvedValue({ data: [], error: null })
  bucket.remove.mockReset().mockResolvedValue({ data: [], error: null })
  bucket.upload.mockReset().mockResolvedValue({ data: {}, error: null })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x')
})

describe("a group's photo", () => {
  it("gets a new name every time, in the uploader's folder for the group", () => {
    expect(api.groupPhotoPathFor(RIDER, 'g1', image, 1766000000000)).toBe(
      'r1/g1/1766000000000.webp',
    )
  })

  it('saves the name first, then uploads and sets the photo, and deletes the one it replaces', async () => {
    const old = 'r1/g1/1765000000000.webp'
    const result = await api.saveGroupDetails(
      RIDER,
      { id: 'g1', photoPath: old },
      { name: 'Saule', description: '' },
      { kind: 'new', image },
    )
    expect(result.ok).toBe(true)
    const calls = client.rpc.mock.calls.map(([fn]) => fn)
    expect(calls).toEqual(['edit_group', 'set_group_photo'])
    const [uploaded] = bucket.upload.mock.calls[0] as [string]
    expect(uploaded).toMatch(/^r1\/g1\/\d{13}\.webp$/)
    expect(client.rpc).toHaveBeenLastCalledWith('set_group_photo', {
      group_id: 'g1',
      path: uploaded,
    })
    expect(bucket.remove).toHaveBeenLastCalledWith([old])
  })

  it('never deletes a photo another owner put up; taking it down sets none', async () => {
    const theirs = 'r9/g1/1765000000000.webp'
    await api.saveGroupDetails(
      RIDER,
      { id: 'g1', photoPath: theirs },
      { name: 'Saule', description: '' },
      { kind: 'remove' },
    )
    expect(client.rpc).toHaveBeenLastCalledWith('set_group_photo', {
      group_id: 'g1',
      path: undefined,
    })
    expect(bucket.remove).not.toHaveBeenCalled()
  })

  it('stops at the name when the database refuses it', async () => {
    client.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'group.name_reserved', code: '22023' },
    })
    expect(
      await api.saveGroupDetails(
        RIDER,
        { id: 'g1', photoPath: null },
        { name: 'SOS', description: '' },
        { kind: 'new', image },
      ),
    ).toEqual({ ok: false, error: 'nameReserved' })
    expect(bucket.upload).not.toHaveBeenCalled()
  })
})
