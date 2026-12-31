import { act, render, renderHook, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../auth/authContext'
import { setPushHealth, usePushHealth } from './pushHealth'
import { PushWatcher } from './PushWatcher'

const { checkPush } = vi.hoisted(() => ({ checkPush: vi.fn() }))
vi.mock('./pushHealth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./pushHealth')>()),
  checkPush,
}))

const health = () => renderHook(() => usePushHealth()).result.current
const comeBack = () => act(() => void document.dispatchEvent(new Event('visibilitychange')))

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
  setPushHealth('unknown')
  checkPush.mockReset().mockResolvedValue('ok')
})

describe("this phone's registration, checked (RK-206)", () => {
  it('at every start, for the signed-in rider in their language', async () => {
    start()
    await waitFor(() => expect(health()).toBe('ok'))
    expect(checkPush).toHaveBeenCalledWith('u1', 'en', expect.any(Function))
  })

  it('at every return to the app while something is wrong, until it works again', async () => {
    checkPush.mockResolvedValue('lost')
    start()
    await waitFor(() => expect(health()).toBe('lost'))
    checkPush.mockResolvedValue('ok')
    comeBack()
    await waitFor(() => expect(health()).toBe('ok'))
    expect(checkPush).toHaveBeenCalledTimes(2)
    // Fine a moment ago: not asked again within a minute.
    comeBack()
    expect(checkPush).toHaveBeenCalledTimes(2)
  })

  it('without a network the last answer stands', async () => {
    checkPush.mockResolvedValue('lost')
    start()
    await waitFor(() => expect(health()).toBe('lost'))
    checkPush.mockResolvedValue(null)
    comeBack()
    await waitFor(() => expect(checkPush).toHaveBeenCalledTimes(2))
    expect(health()).toBe('lost')
  })
})
