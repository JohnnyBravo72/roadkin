import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  forgetMine,
  KEPT_MAX_CHARS,
  KEPT_PREFIX,
  peekKept,
  putKept,
  restartKeptForTests,
} from './kept'
import { useKept, useLastReady } from './useKept'

const stored = () => Object.keys(localStorage).filter((name) => name.startsWith(KEPT_PREFIX))

describe('what the app keeps', () => {
  it('has public and own things after a restart, and what is only for this visit not', () => {
    putKept('quests', 'public', [{ id: 'q' }])
    putKept('under-way', 'mine', ['q'])
    putKept('chats', 'visit', ['secret'])
    expect(peekKept('chats')).toEqual(['secret'])
    expect(JSON.stringify(localStorage)).not.toContain('secret')
    restartKeptForTests()
    expect(peekKept('quests')).toEqual([{ id: 'q' }])
    expect(peekKept('under-way')).toEqual(['q'])
    expect(peekKept('chats')).toBeUndefined()
  })

  it('keeps only what anyone may read after a sign-out', () => {
    putKept('quests', 'public', [1])
    putKept('under-way', 'mine', [2])
    putKept('chats', 'visit', [3])
    forgetMine()
    expect(peekKept('quests')).toEqual([1])
    expect(peekKept('under-way')).toBeUndefined()
    expect(peekKept('chats')).toBeUndefined()
    expect(stored()).toEqual([`${KEPT_PREFIX}quests`])
  })

  it('does not read what another version of the app kept, or what is broken', () => {
    localStorage.setItem(
      `${KEPT_PREFIX}old`,
      JSON.stringify({ version: '0.0.1', scope: 'public', at: 1, value: 1 }),
    )
    localStorage.setItem(`${KEPT_PREFIX}broken`, '{')
    expect(peekKept('old')).toBeUndefined()
    expect(peekKept('broken')).toBeUndefined()
  })

  it('removes the oldest first when there is too much', () => {
    vi.useFakeTimers()
    const page = 'x'.repeat(250_000)
    for (let n = 1; n <= 8; n++) {
      vi.setSystemTime(n * 1000)
      putKept(`page${n}`, 'public', page)
    }
    vi.useRealTimers()
    const size = stored().reduce((sum, name) => sum + localStorage.getItem(name)!.length, 0)
    expect(size).toBeLessThanOrEqual(KEPT_MAX_CHARS)
    expect(stored()).not.toContain(`${KEPT_PREFIX}page1`)
    expect(stored()).toContain(`${KEPT_PREFIX}page8`)
  })

  it('takes a page off the phone once it is not public any more', () => {
    putKept('quest:1', 'public', { status: 'published' })
    putKept('quest:1', 'visit', null)
    restartKeptForTests()
    expect(peekKept('quest:1')).toBeUndefined()
  })
})

describe('useKept', () => {
  it('shows what it has at once and changes only what really changed', async () => {
    const first = [{ id: 1 }]
    putKept('list', 'public', first)
    const load = vi.fn(async () => ({ ok: true as const, value: [{ id: 1 }] }))
    let renders = 0
    const { result } = renderHook(() => {
      renders += 1
      return useKept('list', 'public', load)
    })
    expect(result.current.value).toBe(first)
    const before = renders
    await act(async () => {})
    expect(load).toHaveBeenCalledOnce()
    expect(result.current.value).toBe(first)
    expect(renders).toBe(before)
  })

  it('says it failed only when it has nothing to show', async () => {
    const load = async () => ({ ok: false as const, error: 'network' })
    const empty = renderHook(() => useKept('a', 'public', load))
    await waitFor(() => expect(empty.result.current.error).toBe('network'))
    putKept('b', 'public', 1)
    const known = renderHook(() => useKept('b', 'public', load))
    await act(async () => {})
    expect(known.result.current).toMatchObject({ value: 1, error: null })
  })

  it("drops an answer that arrives after its rider's sign-out", async () => {
    let answer: (value: { ok: true; value: string }) => void = () => {}
    const load = () => new Promise<{ ok: true; value: string }>((resolve) => (answer = resolve))
    const { result } = renderHook(() => useKept('mine', 'visit', load))
    forgetMine()
    await act(async () => answer({ ok: true, value: 'theirs' }))
    expect(result.current.value).toBeUndefined()
  })

  it('lets a later answer stand when an earlier question is answered after it', async () => {
    const answers: ((value: { ok: true; value: number }) => void)[] = []
    const load = () =>
      new Promise<{ ok: true; value: number }>((resolve) => void answers.push(resolve))
    const { result } = renderHook(() => useKept('order', 'visit', load))
    act(() => result.current.retry())
    await act(async () => answers[1]({ ok: true, value: 2 }))
    await act(async () => answers[0]({ ok: true, value: 1 }))
    expect(result.current.value).toBe(2)
  })
})

describe('useLastReady', () => {
  type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; value: number }
  it('stands in while loading and without network, in memory only', () => {
    const show = (state: State) => renderHook(() => useLastReady<State>('n', state)).result.current
    expect(show({ status: 'loading' })).toEqual({ status: 'loading' })
    show({ status: 'ready', value: 1 })
    expect(show({ status: 'loading' })).toEqual({ status: 'ready', value: 1 })
    expect(show({ status: 'error' })).toEqual({ status: 'ready', value: 1 })
    expect(stored()).toEqual([])
  })
})
