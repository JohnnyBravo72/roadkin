import { act, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'

const getMainBike = vi.fn()
vi.mock('../../lib/api/garage', () => ({ getMainBike: (id: string) => getMainBike(id) }))

const {
  forgetMainBike,
  MAIN_BIKE_STORAGE_KEY,
  rememberMainBike,
  resetMainBikeForTests,
  useRideIcon,
} = await import('./mainBike')

function RideIcon() {
  return <span data-testid="icon">{useRideIcon()}</span>
}

const signedIn = (id: string): AuthState => ({ status: 'signedIn', user: { id, email: null } })

function renderAs(state: AuthState) {
  return render(
    <AuthContext value={state}>
      <RideIcon />
    </AuthContext>,
  )
}

const icon = () => screen.getByTestId('icon').textContent

beforeEach(() => {
  localStorage.clear()
  resetMainBikeForTests()
  getMainBike.mockReset()
  getMainBike.mockResolvedValue({ ok: true, value: null })
})

describe('the Ride button’s icon (D41)', () => {
  it('shows the main bike’s type kept on the phone, without asking the database', () => {
    localStorage.setItem(MAIN_BIKE_STORAGE_KEY, JSON.stringify({ rider: 'r1', type: 'enduro' }))
    resetMainBikeForTests()
    renderAs(signedIn('r1'))
    expect(icon()).toBe('bike-enduro')
    expect(getMainBike).not.toHaveBeenCalled()
  })

  it('changes the moment another main bike is seen', () => {
    rememberMainBike('r1', { type: 'cruiser' })
    renderAs(signedIn('r1'))
    expect(icon()).toBe('bike-cruiser')
    act(() => rememberMainBike('r1', { type: 'scooter' }))
    expect(icon()).toBe('bike-scooter')
    act(() => rememberMainBike('r1', null))
    expect(icon()).toBe('bike-other')
  })

  it('a new phone asks once, then keeps the answer', async () => {
    getMainBike.mockResolvedValue({ ok: true, value: { type: 'touring' } })
    renderAs(signedIn('r1'))
    expect(icon()).toBe('bike-other')
    await waitFor(() => expect(icon()).toBe('bike-touring'))
    expect(getMainBike).toHaveBeenCalledTimes(1)
    expect(JSON.parse(localStorage.getItem(MAIN_BIKE_STORAGE_KEY) ?? '')).toEqual({
      rider: 'r1',
      type: 'touring',
    })
  })

  it('another account on the same phone never sees the first one’s bike', async () => {
    rememberMainBike('r1', { type: 'sport' })
    getMainBike.mockResolvedValue({ ok: true, value: null })
    renderAs(signedIn('r2'))
    expect(icon()).toBe('bike-other')
    await waitFor(() => expect(getMainBike).toHaveBeenCalledWith('r2'))
    expect(icon()).toBe('bike-other')
  })

  it('guests see the generic motorcycle; signing out removes the kept type', () => {
    rememberMainBike('r1', { type: 'naked' })
    renderAs({ status: 'signedOut', user: null })
    expect(icon()).toBe('bike-other')
    act(() => forgetMainBike())
    expect(localStorage.getItem(MAIN_BIKE_STORAGE_KEY)).toBeNull()
  })

  it('a bike without a type, or of type Other, shows the generic motorcycle', () => {
    rememberMainBike('r1', { type: null })
    renderAs(signedIn('r1'))
    expect(icon()).toBe('bike-other')
    act(() => rememberMainBike('r1', { type: 'other' }))
    expect(icon()).toBe('bike-other')
  })
})
