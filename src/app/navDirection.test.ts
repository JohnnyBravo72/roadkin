import type { DataRouter, RouterState } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { getNavDirection, navDirectionFor, trackNavDirection } from './navDirection'

describe('navDirectionFor', () => {
  it('slides forward on push and replace', () => {
    expect(navDirectionFor('PUSH', 0, 1)).toBe('forward')
    expect(navDirectionFor('REPLACE', 1, 1)).toBe('forward')
  })

  it('compares history positions on pop', () => {
    expect(navDirectionFor('POP', 2, 1)).toBe('back')
    expect(navDirectionFor('POP', 3, 0)).toBe('back') // history.go(-3)
    expect(navDirectionFor('POP', 1, 2)).toBe('forward')
    expect(navDirectionFor('POP', 1, 1)).toBe('none')
  })

  it('assumes back when a position is unknown', () => {
    expect(navDirectionFor('POP', null, 1)).toBe('back')
    expect(navDirectionFor('POP', 1, null)).toBe('back')
  })

  it('honours a hint on push/replace but not on pop', () => {
    expect(navDirectionFor('REPLACE', 0, 0, 'back')).toBe('back')
    expect(navDirectionFor('REPLACE', 0, 0, 'none')).toBe('none')
    expect(navDirectionFor('POP', 0, 1, 'back')).toBe('forward')
  })
})

/** A stand-in for a data router: just enough state and subscribe() to drive the tracker. */
function fakeRouter(key: string) {
  type Listener = (state: RouterState) => void
  type FakeState = { location: { key: string; state: unknown }; historyAction: string }
  const listeners = new Set<Listener>()
  const router: { state: FakeState; subscribe: (fn: Listener) => () => void } = {
    state: { location: { key, state: null }, historyAction: 'POP' },
    subscribe(fn: Listener) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
  return {
    router: router as unknown as Pick<DataRouter, 'state' | 'subscribe'>,
    emit(historyAction: string, nextKey: string, state: unknown = null) {
      router.state = { location: { key: nextKey, state }, historyAction }
      listeners.forEach((fn) => fn(router.state as unknown as RouterState))
    },
  }
}

describe('trackNavDirection', () => {
  let stop: (() => void) | undefined
  afterEach(() => stop?.())

  it('follows pushes and pops through the history index', () => {
    let index = 0
    const { router, emit } = fakeRouter('default')
    stop = trackNavDirection(router, () => index)
    expect(getNavDirection()).toBe('none')

    index = 1
    emit('PUSH', 'quest')
    expect(getNavDirection()).toBe('forward')

    index = 0
    emit('POP', 'default')
    expect(getNavDirection()).toBe('back')

    index = 1
    emit('POP', 'quest')
    expect(getNavDirection()).toBe('forward')
  })

  it('is right after a reload, for entries created before it', () => {
    // Reloaded on Quest (index 1); Map (index 2) was visited before the reload.
    let index = 1
    const { router, emit } = fakeRouter('quest')
    stop = trackNavDirection(router, () => index)
    expect(getNavDirection()).toBe('none')

    index = 2
    emit('POP', 'map')
    expect(getNavDirection()).toBe('forward')

    index = 1
    emit('POP', 'quest')
    expect(getNavDirection()).toBe('back')
  })

  it('uses a hint on replace and ignores updates that are not navigations', () => {
    const index = 0
    const { router, emit } = fakeRouter('default')
    stop = trackNavDirection(router, () => index)

    emit('REPLACE', 'home', { navDirection: 'back' })
    expect(getNavDirection()).toBe('back')

    emit('PUSH', 'home') // same key: e.g. a loading-state update
    expect(getNavDirection()).toBe('back')
  })
})
