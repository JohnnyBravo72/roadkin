import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/router'
import type { AuthUser } from '../lib/api/auth'
import type { RiderCard } from '../lib/api/kinRequests'

const fake = vi.hoisted(() => ({ user: null as AuthUser | null }))
vi.mock('../lib/api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/auth')>()),
  onAuthChange: (listener: (user: AuthUser | null) => void) => {
    listener(fake.user)
    return () => {}
  },
}))
const api = vi.hoisted(() => ({
  riderByLink: vi.fn(),
  riderProfile: vi.fn(),
  sendKinRequest: vi.fn(),
  myKinRequests: vi.fn(),
}))
vi.mock('../lib/api/kinRequests', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/kinRequests')>()),
  ...api,
}))
vi.mock('../lib/api/kin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/kin')>()),
  listMyKin: vi.fn(async () => ({ ok: true, value: [] })),
}))
// jsdom has no camera: a stand-in whose picture shows the text in `camera.sees`.
const camera = vi.hoisted(() => ({
  sees: null as string | null,
  openCamera: vi.fn(),
  loadFrameReader: vi.fn(),
}))
vi.mock('../lib/camera/qrCamera', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/camera/qrCamera')>()),
  openCamera: camera.openCamera,
  loadFrameReader: camera.loadFrameReader,
}))

const TOKEN = 'K7QM4XPAH4RV9NQT'
const ok = <T,>(value: T) => ({ ok: true, value })
const bruno: RiderCard = {
  id: 'b1',
  handle: 'bruno.k',
  displayName: 'Bruno',
  avatarPath: null,
  bikeModel: 'MT-07',
  relationship: 'none',
  canRequest: true,
}

class FakeTrack extends EventTarget {
  stop = vi.fn()
}
let tracks: FakeTrack[]
const camerasOn = () => tracks.filter((track) => track.stop.mock.calls.length === 0).length
const granted = (track: FakeTrack) => ({
  ok: true,
  stream: { getTracks: () => [track], getVideoTracks: () => [track] },
})

function openScan() {
  const router = createMemoryRouter(routes, { initialEntries: ['/friends', '/friends/scan'] })
  render(<RouterProvider router={router} />)
  return router
}
const scanning = () =>
  waitFor(() => expect(document.querySelector('.qr-view__frame')).toHaveClass('is-on'))
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const showQr = (token: string) => {
  camera.sees = `${window.location.origin}/#rider=${token}`
}

beforeEach(() => {
  fake.user = { id: 'u1', email: 'rider@road.lv' }
  tracks = []
  camera.sees = null
  camera.openCamera.mockReset().mockImplementation(async () => {
    const track = new FakeTrack()
    tracks.push(track)
    return granted(track)
  })
  camera.loadFrameReader.mockReset().mockImplementation(async () => () => camera.sees)
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  api.riderByLink.mockReset().mockResolvedValue(ok(bruno))
  api.riderProfile.mockReset().mockResolvedValue(ok(bruno))
  api.sendKinRequest.mockReset().mockResolvedValue(ok({ result: 'requested' }))
  api.myKinRequests.mockReset().mockResolvedValue(ok({ incoming: [], outgoing: [] }))
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Home › Friends › Scan', () => {
  it("opens the rider behind a RoadKin QR, where Add friend sends a request; the token isn't in the address", async () => {
    const router = openScan()
    await scanning()
    expect(
      screen.getByText(
        "Point the camera at a rider's QR in RoadKin. The picture stays on your phone.",
      ),
    ).toBeVisible()
    showQr(TOKEN)
    expect(await screen.findByRole('heading', { level: 1, name: 'Bruno' })).toBeVisible()
    expect(api.riderByLink).toHaveBeenCalledTimes(1)
    expect(api.riderByLink).toHaveBeenCalledWith(TOKEN)
    expect(api.riderProfile).toHaveBeenCalledWith('b1', TOKEN)
    const { pathname, search, hash } = router.state.location
    expect(pathname + search + hash).toBe('/friends/b1')
    // Opening it asked for nothing yet.
    expect(api.sendKinRequest).not.toHaveBeenCalled()
    expect(camerasOn()).toBe(0)

    fireEvent.click(button('Add friend'))
    await waitFor(() => expect(api.sendKinRequest).toHaveBeenCalledWith('b1', TOKEN))

    // Back goes to Friends, not to the camera.
    await act(() => router.navigate(-1))
    expect(router.state.location.pathname).toBe('/friends')
  })

  it('says so for any other QR, opens nothing and goes on looking', async () => {
    const router = openScan()
    await scanning()
    camera.sees = 'https://example.com/win-a-prize'
    expect(await screen.findByText("That isn't a RoadKin rider's QR.")).toBeVisible()
    expect(router.state.location.pathname).toBe('/friends/scan')
    expect(api.riderByLink).not.toHaveBeenCalled()
    expect(camerasOn()).toBe(1)
    showQr(TOKEN)
    expect(await screen.findByRole('heading', { level: 1, name: 'Bruno' })).toBeVisible()
  })

  it('answers a QR that leads nowhere with one plain line, whatever the reason', async () => {
    api.riderByLink.mockResolvedValueOnce(ok(null))
    openScan()
    await scanning()
    showQr(TOKEN)
    expect(await screen.findByText("This rider isn't available.")).toBeVisible()
    expect(camerasOn()).toBe(0)
    camera.sees = null
    fireEvent.click(button('Scan again'))
    await scanning()
    expect(camerasOn()).toBe(1)
  })

  it("recognises the rider's own QR", async () => {
    api.riderByLink.mockResolvedValueOnce(ok({ ...bruno, relationship: 'self' }))
    const router = openScan()
    await scanning()
    showQr(TOKEN)
    expect(await screen.findByText("That's your own QR.")).toBeVisible()
    expect(router.state.location.pathname).toBe('/friends/scan')
  })

  it('says when there is no connection', async () => {
    api.riderByLink.mockResolvedValueOnce({ ok: false, error: 'network' })
    openScan()
    await scanning()
    showQr(TOKEN)
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection.')
    expect(button('Scan again')).toBeVisible()
  })

  it('says how to allow a blocked camera, and offers the nickname search instead', async () => {
    camera.openCamera.mockResolvedValueOnce({ ok: false, error: 'denied' })
    openScan()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "RoadKin isn't allowed to use the camera.",
    )
    expect(screen.getByText(/^Android: in Chrome/)).toHaveTextContent(
      `allow ${window.location.hostname}.`,
    )
    expect(screen.getByText(/^iPhone: /)).toBeVisible()
    expect(screen.getByRole('link', { name: 'Find by nickname' })).toHaveAttribute(
      'href',
      '/friends?tab=find',
    )
    // What reads QR codes isn't even downloaded.
    expect(camera.loadFrameReader).not.toHaveBeenCalled()
    fireEvent.click(button('Try again'))
    await scanning()
  })

  it('in the Android app, says where the phone allows the camera', async () => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true, nativePromise: vi.fn() })
    camera.openCamera.mockResolvedValueOnce({ ok: false, error: 'denied' })
    openScan()
    expect(await screen.findByText(/Apps › RoadKin › Permissions/)).toBeVisible()
    expect(screen.queryByText(/Chrome/)).toBeNull()
    vi.unstubAllGlobals()
  })

  it.each([
    ['missing', "RoadKin can't find a camera on this device."],
    ['failed', "The camera didn't start. Another app may be using it."],
  ])('says what is wrong when the camera is %s', async (error, message) => {
    camera.openCamera.mockResolvedValueOnce({ ok: false, error })
    openScan()
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.queryByText(/^Android/)).toBeNull()
  })

  it("turns the camera off when the reader doesn't load, and says so", async () => {
    camera.loadFrameReader.mockRejectedValueOnce(new Error('404'))
    openScan()
    expect(await screen.findByRole('alert')).toHaveTextContent("The scanner didn't load.")
    expect(camerasOn()).toBe(0)
  })

  it('says so when the camera stops by itself', async () => {
    openScan()
    await scanning()
    act(() => void tracks[0].dispatchEvent(new Event('ended')))
    expect(await screen.findByRole('alert')).toHaveTextContent("The camera didn't start.")
  })

  it('turns the camera off when the rider leaves, also while the phone is still asking', async () => {
    const router = openScan()
    await scanning()
    await act(() => router.navigate('/friends'))
    expect(camerasOn()).toBe(0)

    let allow: (answer: unknown) => void = () => {}
    const late = new FakeTrack()
    camera.openCamera.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          allow = resolve
        }),
    )
    await act(() => router.navigate('/friends/scan'))
    await act(() => router.navigate('/friends'))
    await act(async () => allow(granted(late)))
    expect(late.stop).toHaveBeenCalled()
  })

  it('turns the camera off in the background and on again in front', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    openScan()
    await scanning()
    visibility.mockReturnValue('hidden')
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(camerasOn()).toBe(0)
    visibility.mockReturnValue('visible')
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    await scanning()
    expect(camerasOn()).toBe(1)
  })

  it('asks a guest to sign in, with the camera off', async () => {
    fake.user = null
    openScan()
    expect(await screen.findByText('Sign in to add riders you know as friends.')).toBeVisible()
    expect(camera.openCamera).not.toHaveBeenCalled()
  })
})
