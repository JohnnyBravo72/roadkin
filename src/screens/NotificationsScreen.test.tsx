import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/router'
import type { AuthUser } from '../lib/api/auth'

vi.mock('../lib/api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/auth')>()),
  onAuthChange: (listener: (user: AuthUser | null) => void) => {
    listener({ id: 'u1', email: 'rider@road.lv' })
    return () => {}
  },
}))
vi.mock('../lib/api/profile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/profile')>()),
  getMyProfile: vi.fn(() => new Promise(() => {})),
}))
const api = vi.hoisted(() => ({
  pushChoices: vi.fn(),
  savePushChoices: vi.fn(),
  savePushSubscription: vi.fn(),
  removePushSubscription: vi.fn(),
}))
vi.mock('../lib/api/push', () => api)
const phone = vi.hoisted(() => ({
  phonePush: vi.fn(),
  currentSubscription: vi.fn(),
  startPushOnThisPhone: vi.fn(),
  endPushOnThisPhone: vi.fn(),
}))
vi.mock('../features/push/thisPhone', () => phone)

const SUBSCRIPTION = { endpoint: 'https://fcm.googleapis.com/fcm/send/x' }
const toggle = (name: string) => screen.findByRole('switch', { name })
const toast = () => document.querySelector('.toast-region')

function open() {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: ['/settings/notifications'] })}
    />,
  )
}

beforeEach(() => {
  api.pushChoices.mockReset().mockResolvedValue({
    ok: true,
    value: { friends: true, rideOuts: true, onlySafetyWhileRiding: true },
  })
  api.savePushChoices.mockReset().mockResolvedValue({ ok: true, value: null })
  api.savePushSubscription.mockReset().mockResolvedValue(true)
  api.removePushSubscription.mockReset().mockResolvedValue(true)
  phone.phonePush.mockReset().mockResolvedValue('off')
  phone.currentSubscription.mockReset().mockResolvedValue(null)
  phone.startPushOnThisPhone.mockReset().mockResolvedValue(SUBSCRIPTION)
  phone.endPushOnThisPhone.mockReset().mockResolvedValue(undefined)
})

describe('this phone', () => {
  it('asks only when the rider turns it on, and saves the phone in their language', async () => {
    open()
    const onPhone = await toggle('Notifications on this phone')
    expect(onPhone).not.toBeChecked()
    expect(phone.startPushOnThisPhone).not.toHaveBeenCalled()

    phone.phonePush.mockResolvedValue('on')
    fireEvent.click(onPhone)
    await waitFor(() => expect(onPhone).toBeChecked())
    expect(api.savePushSubscription).toHaveBeenCalledWith(SUBSCRIPTION, 'en')
    expect(toast()).toHaveTextContent('Saved.')
  })

  it('does not stay on when the database could not save it', async () => {
    api.savePushSubscription.mockResolvedValue(false)
    open()
    fireEvent.click(await toggle('Notifications on this phone'))
    await waitFor(() => expect(toast()).toHaveTextContent("That didn't work. Try again."))
    expect(phone.endPushOnThisPhone).toHaveBeenCalled()
    expect(await toggle('Notifications on this phone')).not.toBeChecked()
  })

  it('turned off, it ends in the browser and in the database', async () => {
    phone.phonePush.mockResolvedValue('on')
    phone.currentSubscription.mockResolvedValue(SUBSCRIPTION)
    open()
    const onPhone = await toggle('Notifications on this phone')
    phone.phonePush.mockResolvedValue('off')
    fireEvent.click(onPhone)
    await waitFor(() =>
      expect(api.removePushSubscription).toHaveBeenCalledWith(SUBSCRIPTION.endpoint),
    )
    expect(phone.endPushOnThisPhone).toHaveBeenCalled()
    await waitFor(() => expect(onPhone).not.toBeChecked())
  })

  it.each([
    ['denied', /blocked in this phone's settings/],
    ['install', /Add to Home Screen/],
  ])('says why it can not be turned on (%s)', async (state, why) => {
    phone.phonePush.mockResolvedValue(state)
    open()
    expect(await toggle('Notifications on this phone')).toBeDisabled()
    expect(screen.getByText(why)).toBeVisible()
  })

  it('is not offered by a build without a push key', async () => {
    phone.phonePush.mockResolvedValue('unavailable')
    open()
    expect(await toggle('Ride-outs')).toBeChecked()
    expect(screen.queryByRole('switch', { name: 'Notifications on this phone' })).toBeNull()
  })
})

describe('what is pushed', () => {
  it('saves each kind on the tap, and puts it back when that fails', async () => {
    open()
    const friends = await toggle('Friends')
    fireEvent.click(friends)
    await waitFor(() =>
      expect(api.savePushChoices).toHaveBeenCalledWith('u1', {
        friends: false,
        rideOuts: true,
        onlySafetyWhileRiding: true,
      }),
    )
    expect(friends).not.toBeChecked()

    api.savePushChoices.mockResolvedValue({ ok: false, error: 'network' })
    const rideOuts = await toggle('Ride-outs')
    await waitFor(() => expect(rideOuts).toBeEnabled())
    fireEvent.click(rideOuts)
    await waitFor(() => expect(toast()).toHaveTextContent("That didn't work. Try again."))
    expect(rideOuts).toBeChecked()
  })
})
