import { renderHook, act } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { QuestCard } from '../../lib/api/quests'
import { nearestQuest } from './nearestQuest'
import { endFirstStep, useFirstStepsOver } from './stepsOver'

const quest = (id: string, start: [number, number] | null, availableUntil: string | null = null) =>
  ({ id, start, availableFrom: null, availableUntil }) as QuestCard

const RIGA: [number, number] = [24.1, 56.95]

describe('the nearest quest', () => {
  it('goes by the first stop, among those open today', () => {
    const quests = [
      quest('far', [21.0, 56.5]),
      quest('over', [24.1, 56.95], '2026-12-01'),
      quest('nowhere', null),
      quest('near', [24.2, 57.0]),
    ]
    expect(nearestQuest(quests, RIGA, '2026-12-30')?.quest.id).toBe('near')
    expect(nearestQuest([], RIGA, '2026-12-30')).toBeNull()
  })
})

describe('steps that are over', () => {
  beforeEach(() => localStorage.clear())

  it('are kept by rider', () => {
    const { result, rerender } = renderHook(({ id }) => useFirstStepsOver(id), {
      initialProps: { id: 'u1' },
    })
    expect(result.current).toEqual([])
    act(() => endFirstStep('u1', 'invite'))
    expect(result.current).toEqual(['invite'])
    act(() => endFirstStep('u1', 'quest'))
    expect(result.current).toEqual(['invite', 'quest'])
    rerender({ id: 'u2' })
    expect(result.current).toEqual([])
  })
})
