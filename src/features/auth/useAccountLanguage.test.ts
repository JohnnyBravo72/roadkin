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

  it('saves a switch back to a language it saved earlier, without a reload', async () => {
    // The live test of 6 Dec 2026: English saved, then Russian, then back to English.
    const { rerender } = renderHook(({ user }) => useAccountLanguage(user), {
      initialProps: { user: rider() },
    })
    expect(saveAccountLanguage).toHaveBeenLastCalledWith('en')
    rerender({ user: rider('en') }) // Supabase sends the updated account
    await act(() => setLanguage('ru'))
    rerender({ user: rider('ru') })
    await act(() => setLanguage('en'))
    expect(saveAccountLanguage).toHaveBeenCalledTimes(3)
    expect(saveAccountLanguage).toHaveBeenLastCalledWith('en')
  })

  it('saves again after signing in to an account whose language changed, without a reload', async () => {
    // The live test of 6 Dec 2026: English saved earlier in this page; meanwhile the account
    // got Russian; signing in again with the app in English must save English again.
    await act(() => setLanguage('en')) // this device chose English
    const { rerender } = renderHook(({ user }) => useAccountLanguage(user), {
      initialProps: { user: rider() as AuthUser | null },
    })
    expect(saveAccountLanguage).toHaveBeenLastCalledWith('en')
    rerender({ user: rider('en') })
    rerender({ user: null }) // signed out
    rerender({ user: rider('ru') }) // signed in again
    expect(saveAccountLanguage).toHaveBeenCalledTimes(2)
    expect(saveAccountLanguage).toHaveBeenLastCalledWith('en')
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
