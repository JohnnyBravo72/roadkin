import { act, render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../auth/authContext'
import { PushWatcher } from './PushWatcher'

const api = vi.hoisted(() => ({ savePushSubscription: vi.fn() }))
vi.mock('../../lib/api/push', () => api)
const phone = vi.hoisted(() => ({
  currentSubscription: vi.fn(),
  rememberPushFor: vi.fn(),
  renewPushOnThisPhone: vi.fn(),
}))
vi.mock('./thisPhone', () => phone)

const KEPT = { endpoint: 'https://fcm.googleapis.com/fcm/send/kept' }
const RENEWED = { endpoint: 'https://fcm.googleapis.com/fcm/send/new' }

function start() {
  render(
    <AuthContext value={{ status: 'signedIn', user: { id: 'u1', email: 'rider@road.lv' } }}>
      <MemoryRouter>
        <PushWatcher />
      </MemoryRouter>
    </AuthContext>,
  )
}

beforeEach(() => {
  api.savePushSubscription.mockReset().mockResolvedValue(true)
  phone.currentSubscription.mockReset().mockResolvedValue(null)
  phone.rememberPushFor.mockReset()
  phone.renewPushOnThisPhone.mockReset().mockResolvedValue(null)
})

describe('push kept in step at start', () => {
  it('saves the registration the phone has, and remembers whose it is', async () => {
    phone.currentSubscription.mockResolvedValue(KEPT)
    start()
    await waitFor(() => expect(api.savePushSubscription).toHaveBeenCalledWith(KEPT, 'en'))
    expect(phone.rememberPushFor).toHaveBeenCalledWith('u1')
    expect(phone.renewPushOnThisPhone).not.toHaveBeenCalled()
  })

  it('registers a lost one again and saves it (RK-206)', async () => {
    phone.renewPushOnThisPhone.mockResolvedValue(RENEWED)
    start()
    await waitFor(() => expect(api.savePushSubscription).toHaveBeenCalledWith(RENEWED, 'en'))
    expect(phone.renewPushOnThisPhone).toHaveBeenCalledWith('u1')
  })

  it('also when the app comes back to the screen', async () => {
    start()
    await waitFor(() => expect(phone.renewPushOnThisPhone).toHaveBeenCalledTimes(1))
    phone.renewPushOnThisPhone.mockResolvedValue(RENEWED)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await waitFor(() => expect(api.savePushSubscription).toHaveBeenCalledWith(RENEWED, 'en'))
  })

  it('saves nothing when there is nothing to renew', async () => {
    start()
    await waitFor(() => expect(phone.renewPushOnThisPhone).toHaveBeenCalled())
    expect(api.savePushSubscription).not.toHaveBeenCalled()
  })
})
