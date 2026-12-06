import { describe, expect, it, vi } from 'vitest'
import { APP_PATHS, buildStamp } from './buildStamp.ts'

const SHA = '9868fc2a1b3c4d5e6f708192a3b4c5d6e7f80912'

describe('build stamp', () => {
  it('is the last commit that changed the app, shortened to 7 characters', () => {
    const git = vi.fn((args: string[]) => (args[0] === 'rev-parse' ? 'false\n' : `${SHA}\n`))
    expect(buildStamp(git)).toBe('9868fc2')
    expect(git).toHaveBeenLastCalledWith(['log', '-1', '--format=%H', '--', ...APP_PATHS])
  })

  it('looks only at what reaches the app, not docs, e2e tests, the database or unit tests', () => {
    expect(APP_PATHS).toEqual(expect.arrayContaining(['src', 'public', 'index.html']))
    for (const other of ['docs', 'e2e', 'supabase', '.github']) {
      expect(APP_PATHS).not.toContain(other)
    }
    expect(APP_PATHS).toContain(':(exclude,glob)src/**/*.test.tsx')
  })

  it('is empty in a shallow clone, where the oldest commit seems to change every file', () => {
    const git = vi.fn((args: string[]) => (args[0] === 'rev-parse' ? 'true\n' : `${SHA}\n`))
    expect(buildStamp(git)).toBe('')
    expect(git).toHaveBeenCalledTimes(1)
  })

  it('is empty without git', () => {
    const git = vi.fn(() => {
      throw new Error('spawn git ENOENT')
    })
    expect(buildStamp(git)).toBe('')
  })
})
