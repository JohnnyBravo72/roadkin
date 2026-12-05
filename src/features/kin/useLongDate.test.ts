import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import i18n from '../../i18n'
import { useLongDate } from './useLongDate'

describe('useLongDate', () => {
  // Russian needs the genitive month ("11 декабря"): the texts around it say «с …» and «до …».
  it.each([
    ['en', '11 December'],
    ['lv', '11. decembris'],
    ['ru', '11 декабря'],
  ])('writes a day in %s as "%s"', async (code, expected) => {
    await act(() => i18n.changeLanguage(code))
    const { result } = renderHook(() => useLongDate())
    expect(result.current('2026-12-11T10:00:00Z')).toBe(expected)
  })
})
