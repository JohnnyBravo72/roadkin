import { describe, expect, it, vi } from 'vitest'
import { insertWithSlug, slugFrom } from './slug'

describe('slugFrom', () => {
  it.each([
    ['Coast Road', 'coast-road'],
    ['TYRES & More', 'tyres-more'],
    ['Ķiveres', 'kiveres'],
    ['Līgo 2027!', 'ligo-2027'],
    ['Замки', 'theme'],
    ['', 'theme'],
  ])('%s → %s', (name, slug) => {
    expect(slugFrom(name, [], 'theme')).toBe(slug)
  })

  it('adds a number when the name is taken, and stays within 40 characters', () => {
    expect(slugFrom('Coast', ['coast'], 'theme')).toBe('coast-2')
    expect(slugFrom('Coast', ['coast', 'coast-2'], 'theme')).toBe('coast-3')
    const long = slugFrom('Castles '.repeat(8), [], 'theme')
    expect(slugFrom('Castles '.repeat(8), [long], 'theme').length).toBeLessThanOrEqual(40)
    expect(long).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })
})

describe('insertWithSlug', () => {
  it('tries the next name when another admin was faster', async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValue({ data: [{ slug: 'coast' }], error: null })
    const insert = vi
      .fn()
      .mockResolvedValueOnce({ error: { code: '23505' } })
      .mockResolvedValue({ error: null })
    expect(await insertWithSlug('Coast', 'theme', read, insert)).toEqual({ error: null })
    expect(insert.mock.calls).toEqual([['coast'], ['coast-2']])
  })

  it('adds nothing when the names in use cannot be read, and passes other errors on', async () => {
    const insert = vi.fn().mockResolvedValue({ error: { code: '42501' } })
    const down = { code: 'down' }
    expect(
      await insertWithSlug('A', 'x', async () => ({ data: null, error: down }), insert),
    ).toEqual({ error: down })
    expect(insert).not.toHaveBeenCalled()
    expect(await insertWithSlug('A', 'x', async () => ({ data: [], error: null }), insert)).toEqual(
      { error: { code: '42501' } },
    )
    expect(insert).toHaveBeenCalledTimes(1)
  })
})
