import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n, { setLanguage } from '../../i18n'
import type { AuthUser } from '../../lib/api/auth'

const saveAccountLanguage = vi.fn()
vi.mock('../../lib/api/auth', () => ({
  saveAccountLanguage: (code: string) => saveAccountLanguage(code),
}))

const { useAccountLanguage } = await import('./useAccountLanguage')

const rider = (language?: string): AuthUser => ({
  id: 'r1',
  email: 'rider@road.lv',
  ...(language ? { language } : {}),
})

beforeEach(() => {
  saveAccountLanguage.mockReset()
  saveAccountLanguage.mockResolvedValue({ ok: true })
})

describe('useAccountLanguage', () => {
  it('does nothing for a signed-out visitor', () => {
    renderHook(() => useAccountLanguage(null))
    expect(saveAccountLanguage).not.toHaveBeenCalled()
  })

  it('saves the language on an account that has none yet (e.g. a Google sign-up)', () => {
    renderHook(() => useAccountLanguage(rider()))
    expect(saveAccountLanguage).toHaveBeenCalledWith('en')
  })

  it('leaves an account alone that already has the app language', () => {
    renderHook(() => useAccountLanguage(rider('en')))
    expect(saveAccountLanguage).not.toHaveBeenCalled()
  })

  it('makes a device where the rider never chose a language follow the account', async () => {
    renderHook(() => useAccountLanguage(rider('ru')))
    await waitFor(() => expect(i18n.resolvedLanguage).toBe('ru'))
    expect(saveAccountLanguage).not.toHaveBeenCalled()
  })

  it("saves the device's own choice on the account", async () => {
    await act(() => setLanguage('lv'))
    renderHook(() => useAccountLanguage(rider('ru')))
    expect(i18n.resolvedLanguage).toBe('lv')
    expect(saveAccountLanguage).toHaveBeenCalledWith('lv')
  })

  it('saves a switch made while signed in', async () => {
    renderHook(() => useAccountLanguage(rider('en')))
    await act(() => setLanguage('ru'))
    expect(saveAccountLanguage).toHaveBeenCalledTimes(1)
    expect(saveAccountLanguage).toHaveBeenCalledWith('ru')
  })

  it('asks once per language, never in a loop, when the account does not change', () => {
    saveAccountLanguage.mockResolvedValue({ ok: false, error: 'network' })
    const { rerender } = renderHook(({ user }) => useAccountLanguage(user), {
      initialProps: { user: rider() },
    })
    // A token refresh: the same rider again, still without a language.
    rerender({ user: rider() })
    rerender({ user: rider() })
    expect(saveAccountLanguage).toHaveBeenCalledTimes(1)
  })
})
