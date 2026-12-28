import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/router'
import { PENDING_KIN_STORAGE_KEY, resetKinRedirects } from '../features/kin/pendingKin'
import type { AuthUser } from '../lib/api/auth'
import type { Kin, KinInviteOpened } from '../lib/api/kin'
import type { KinRequest, MyKinRequests, RiderCard } from '../lib/api/kinRequests'
import { fireKinChange, watchedRiders } from '../test/riderLiveFake'

// Signed in (or not) as the test decides; the Friends API is faked.
const fake = vi.hoisted(() => ({ user: null as AuthUser | null }))
vi.mock('../lib/api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/auth')>()),
  onAuthChange: (listener: (user: AuthUser | null) => void) => {
    listener(fake.user)
    return () => {}
  },
}))
const kinApi = vi.hoisted(() => ({
  createKinInvite: vi.fn(),
  openKinInvite: vi.fn(),
  listMyKin: vi.fn(),
  removeKin: vi.fn(),
}))
vi.mock('../lib/api/kin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/kin')>()),
  ...kinApi,
}))
const requestsApi = vi.hoisted(() => ({
  myKinRequests: vi.fn(),
  answerKinRequest: vi.fn(),
  withdrawKinRequest: vi.fn(),
  searchRiders: vi.fn(),
  kinSuggestions: vi.fn(),
}))
vi.mock('../lib/api/kinRequests', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/kinRequests')>()),
  ...requestsApi,
}))
vi.mock('../lib/api/profile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/profile')>()),
  getMyProfile: vi.fn(() => new Promise(() => {})),
  avatarUrl: vi.fn(async () => null),
}))

const RIDER: AuthUser = { id: 'u1', email: 'rider@road.lv' }
const ANDRIS = { id: 'a1', displayName: 'Andris', bikeModel: 'Africa Twin' }
const KIN: Kin = {
  id: 'k1',
  displayName: 'Elīna',
  avatarPath: null,
  bikeModel: 'Ténéré 700',
  kinSince: '2026-12-01T10:00:00Z',
}
const request = (id: string, displayName: string, handle: string): KinRequest => ({
  id,
  handle,
  displayName,
  avatarPath: null,
  bikeModel: null,
  sentAt: '2026-12-05T10:00:00Z',
  expiresAt: '2027-01-04T10:00:00Z',
})
const BRUNO = request('b1', 'Bruno', 'bruno.k')
const DACE = request('d1', 'Dace', 'dace.l')
const LIENE = request('l1', 'Liene', 'liene')
const card = (id: string, displayName: string, handle: string): RiderCard => ({
  id,
  handle,
  displayName,
  avatarPath: null,
  bikeModel: 'MT-07',
  relationship: 'none',
  canRequest: true,
})
const requests = (incoming: KinRequest[], outgoing: KinRequest[] = []): MyKinRequests => ({
  incoming,
  outgoing,
})
const ok = <T,>(value: T) => ({ ok: true, value })
const opened = (result: KinInviteOpened['result'], inviter = ANDRIS): KinInviteOpened => ({
  result,
  inviter: result === 'ok' || result === 'alreadyKin' || result === 'kin' ? inviter : null,
})

function renderAt(...entries: string[]) {
  const router = createMemoryRouter(routes, { initialEntries: entries })
  render(<RouterProvider router={router} />)
  return router
}

const titled = (name: string) => screen.findByRole('heading', { level: 1, name })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const tab = (name: string | RegExp) => screen.getByRole('tab', { name })
const toast = () => document.querySelector('.toast-region')
const typeCode = (value: string) =>
  fireEvent.change(screen.getByLabelText('Invite code'), { target: { value } })

beforeEach(() => {
  fake.user = RIDER
  resetKinRedirects()
  sessionStorage.clear()
  kinApi.createKinInvite
    .mockReset()
    .mockResolvedValue(ok({ code: 'K7QM4XPA', expiresAt: '2026-12-11T18:00:00Z' }))
  kinApi.openKinInvite.mockReset().mockResolvedValue(ok(opened('ok')))
  kinApi.listMyKin.mockReset().mockResolvedValue(ok([KIN]))
  kinApi.removeKin.mockReset().mockResolvedValue(ok(true))
  requestsApi.myKinRequests.mockReset().mockResolvedValue(ok(requests([])))
  requestsApi.answerKinRequest.mockReset().mockResolvedValue(ok('kin'))
  requestsApi.withdrawKinRequest.mockReset().mockResolvedValue(ok(true))
  requestsApi.searchRiders.mockReset().mockResolvedValue(ok([]))
  requestsApi.kinSuggestions.mockReset().mockResolvedValue(ok([]))
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Home › Friends', () => {
  it('is linked from Home and lists my friends, each opening their screen', async () => {
    const router = renderAt('/')
    fireEvent.click(await screen.findByRole('link', { name: 'Friends' }))
    await titled('Friends')
    expect(router.state.location.pathname).toBe('/friends')
    expect(tab('My friends')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('link', { name: 'My QR' })).toHaveAttribute('href', '/friends/qr')
    expect(screen.getByRole('link', { name: 'Scan' })).toHaveAttribute('href', '/friends/scan')
    const list = screen.getByRole('list')
    expect(within(list).getByText('Elīna')).toBeVisible()
    expect(within(list).getByText('Ténéré 700')).toBeVisible()
    expect(within(list).getByText('Friends since 1 December')).toBeVisible()
    expect(within(list).getByRole('link', { name: /Elīna/ })).toHaveAttribute('href', '/friends/k1')
  })

  it('the old address in the Garage still opens it', async () => {
    const router = renderAt('/garage/kin')
    await titled('Friends')
    expect(router.state.location.pathname).toBe('/friends')
  })

  it('says so when there are no friends yet', async () => {
    kinApi.listMyKin.mockResolvedValue(ok([]))
    renderAt('/friends')
    expect(await screen.findByText('No friends yet. Invite a rider you know.')).toBeVisible()
  })

  it('asks a guest to sign in, and says an opened invite waits', async () => {
    fake.user = null
    renderAt('/friends')
    expect(await screen.findByText('Sign in to add riders you know as friends.')).toBeVisible()
    expect(kinApi.listMyKin).not.toHaveBeenCalled()
    expect(watchedRiders()).toEqual([])

    sessionStorage.setItem(PENDING_KIN_STORAGE_KEY, 'K7QM4XPB')
    renderAt('/friends')
    expect(
      await screen.findByText(
        'Sign in to answer the friend invite you opened. It waits here until you do.',
      ),
    ).toBeVisible()
    expect(kinApi.openKinInvite).not.toHaveBeenCalled()
  })

  it('moves between sections with the arrow keys, keeping the section in the address', async () => {
    const router = renderAt('/friends')
    await titled('Friends')
    tab('My friends').focus()
    fireEvent.keyDown(tab('My friends'), { key: 'ArrowRight' })
    expect(tab('Requests')).toHaveAttribute('aria-selected', 'true')
    expect(tab('Requests')).toHaveFocus()
    expect(router.state.location.search).toBe('?tab=requests')
    fireEvent.keyDown(tab('Requests'), { key: 'End' })
    expect(tab('Find')).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(tab('Find'), { key: 'ArrowRight' })
    expect(tab('My friends')).toHaveAttribute('aria-selected', 'true')
    expect(router.state.location.search).toBe('')
  })
})

describe('requests', () => {
  it("shows Home's badge with the count waiting, opening Requests", async () => {
    requestsApi.myKinRequests.mockResolvedValue(ok(requests([BRUNO, DACE], [LIENE])))
    const router = renderAt('/')
    const row = await screen.findByRole('link', { name: 'Friends, 2 requests' })
    fireEvent.click(row)
    await titled('Friends')
    expect(router.state.location.search).toBe('?tab=requests')
    expect(tab(/Requests/)).toHaveAttribute('aria-selected', 'true')
    expect(tab(/Requests/)).toHaveTextContent('Requests2')
    expect(screen.getByRole('heading', { level: 2, name: 'Waiting for you' })).toBeVisible()
    expect(screen.getByRole('heading', { level: 2, name: 'Sent by you' })).toBeVisible()
    expect(screen.getAllByText('Sent 5 December')).toHaveLength(3)
  })

  it('has no badge without requests waiting', async () => {
    requestsApi.myKinRequests.mockResolvedValue(ok(requests([], [LIENE])))
    renderAt('/')
    expect(await screen.findByRole('link', { name: 'Friends' })).toHaveAttribute('href', '/friends')
  })

  it('a new request arrives live: the database signals, the app asks again', async () => {
    renderAt('/')
    await screen.findByRole('link', { name: 'Friends' })
    expect(watchedRiders()).toEqual(['u1'])
    expect(requestsApi.myKinRequests).toHaveBeenCalledTimes(1)

    requestsApi.myKinRequests.mockResolvedValue(ok(requests([BRUNO])))
    fireKinChange('u1')
    expect(await screen.findByRole('link', { name: 'Friends, 1 request' })).toBeVisible()
    expect(requestsApi.myKinRequests).toHaveBeenCalledTimes(2)
  })

  it('accepts a request: friends, and both lists ask again', async () => {
    requestsApi.myKinRequests.mockResolvedValue(ok(requests([BRUNO])))
    renderAt('/friends?tab=requests')
    fireEvent.click(await screen.findByRole('button', { name: 'Accept Bruno as a friend' }))
    await waitFor(() => expect(toast()).toHaveTextContent('You and Bruno are now friends.'))
    expect(requestsApi.answerKinRequest).toHaveBeenCalledWith('b1', true)
    await waitFor(() => expect(requestsApi.myKinRequests).toHaveBeenCalledTimes(2))
    expect(kinApi.listMyKin).toHaveBeenCalledTimes(2)
  })

  it('declines a request and says the sender isn’t told', async () => {
    requestsApi.myKinRequests.mockResolvedValue(ok(requests([BRUNO])))
    requestsApi.answerKinRequest.mockResolvedValue(ok('declined'))
    renderAt('/friends?tab=requests')
    requestsApi.myKinRequests.mockResolvedValue(ok(requests([])))
    fireEvent.click(await screen.findByRole('button', { name: "Decline Bruno's request" }))
    await waitFor(() => expect(toast()).toHaveTextContent("Declined. Bruno isn't told."))
    expect(requestsApi.answerKinRequest).toHaveBeenCalledWith('b1', false)
    expect(await screen.findByText(/No requests right now/)).toBeVisible()
  })

  it('withdraws a request the rider sent', async () => {
    requestsApi.myKinRequests.mockResolvedValue(ok(requests([], [LIENE])))
    renderAt('/friends?tab=requests')
    const withdraw = await screen.findByRole('button', { name: 'Withdraw your request to Liene' })
    // The first tap says from when Liene can be asked again (decision P); nothing is sent yet.
    fireEvent.click(withdraw)
    expect(withdraw).toHaveAccessibleName('Tap again to withdraw')
    expect(withdraw).toHaveAccessibleDescription(
      /^If you withdraw it, you can ask Liene again from 4 January/,
    )
    expect(requestsApi.withdrawKinRequest).not.toHaveBeenCalled()
    fireEvent.blur(withdraw)
    expect(withdraw).toHaveAccessibleName('Withdraw your request to Liene')
    expect(screen.queryByText(/If you withdraw it/)).toBeNull()

    fireEvent.click(withdraw)
    fireEvent.click(withdraw)
    await waitFor(() => expect(toast()).toHaveTextContent('Your request to Liene is withdrawn.'))
    expect(requestsApi.withdrawKinRequest).toHaveBeenCalledWith('l1')
  })

  it('says when a request is no longer open', async () => {
    requestsApi.myKinRequests.mockResolvedValue(ok(requests([BRUNO])))
    requestsApi.answerKinRequest.mockResolvedValue(ok('notPending'))
    renderAt('/friends?tab=requests')
    fireEvent.click(await screen.findByRole('button', { name: 'Accept Bruno as a friend' }))
    expect(await screen.findByText("This request isn't open any more.")).toBeVisible()
  })
})

describe('finding a rider', () => {
  async function search(text: string) {
    await titled('Friends')
    fireEvent.change(screen.getByRole('searchbox', { name: 'Name or nickname' }), {
      target: { value: text },
    })
    fireEvent.click(button('Search'))
  }

  it('finds riders; a full nickname is passed on to their screen', async () => {
    requestsApi.searchRiders.mockResolvedValue(
      ok([card('b1', 'Bruno', 'bruno.k'), card('b2', 'Bruno Ozols', 'bruno.o')]),
    )
    renderAt('/friends?tab=find')
    await search(' @Bruno.K ')
    expect(requestsApi.searchRiders).toHaveBeenCalledWith('bruno.k')
    const results = await screen.findByRole('list', { name: 'Riders found' })
    expect(within(results).getByRole('link', { name: /^Bruno\s*@bruno\.k/ })).toHaveAttribute(
      'href',
      '/friends/b1?via=bruno.k',
    )
    expect(within(results).getByRole('link', { name: /Bruno Ozols/ })).toHaveAttribute(
      'href',
      '/friends/b2',
    )
  })

  it('says when nobody is found', async () => {
    renderAt('/friends?tab=find')
    await search('zzz')
    expect(await screen.findByText('No rider found. Try their full nickname.')).toBeVisible()
  })

  it("doesn't ask for one letter", async () => {
    renderAt('/friends?tab=find')
    await search('@b')
    expect(await screen.findByText('Type at least 2 letters.')).toBeVisible()
    expect(requestsApi.searchRiders).not.toHaveBeenCalled()
  })

  it('says when the hourly limit is reached', async () => {
    requestsApi.searchRiders.mockResolvedValue({ ok: false, error: 'tooManySearches' })
    renderAt('/friends?tab=find')
    await search('bruno')
    expect(
      await screen.findByText("That's a lot of searches. Wait a while, then try again."),
    ).toBeVisible()
  })

  it("lists riders you've ridden with only when there are some", async () => {
    renderAt('/friends?tab=find')
    await titled('Friends')
    await waitFor(() => expect(requestsApi.kinSuggestions).toHaveBeenCalled())
    expect(screen.queryByText("Riders you've ridden with")).toBeNull()

    requestsApi.kinSuggestions.mockResolvedValue(ok([card('x1', 'Xenija', 'xenija')]))
    renderAt('/friends?tab=find')
    expect(await screen.findByRole('heading', { name: "Riders you've ridden with" })).toBeVisible()
    expect(screen.getByRole('link', { name: /Xenija/ })).toHaveAttribute('href', '/friends/x1')
  })
})

describe('inviting', () => {
  it('shows the code once made, and copies the link to the root page with the code after #', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderAt('/friends?tab=find')
    await titled('Friends')
    fireEvent.click(button('Create an invite'))

    expect(await screen.findByText('K7QM-4XPA')).toBeVisible()
    expect(screen.getByText('Works once, until 11 December.')).toBeVisible()
    expect(
      screen.getByText(
        'Anyone with this link or code can become your friend. Send it only to the rider you mean.',
      ),
    ).toBeVisible()

    fireEvent.click(button('Copy link'))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${location.origin}/#kin=K7QM4XPA`))
    await waitFor(() => expect(toast()).toHaveTextContent('Invite link copied.'))
  })
})

describe('answering an invite', () => {
  it('opens on its own from a link once signed in: the inviter asks, and Accept makes friends', async () => {
    sessionStorage.setItem(PENDING_KIN_STORAGE_KEY, 'K7QM4XPC')
    const router = renderAt('/')
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Andris invited you to be friends' }),
    ).toBeVisible()
    expect(router.state.location.pathname).toBe('/friends')
    expect(screen.getByText('Africa Twin')).toBeVisible()
    expect(kinApi.openKinInvite).toHaveBeenCalledTimes(1)
    expect(kinApi.openKinInvite).toHaveBeenCalledWith('K7QM4XPC')
    // Used up: after a reload, the request waits in Requests instead.
    await waitFor(() => expect(sessionStorage.getItem(PENDING_KIN_STORAGE_KEY)).toBeNull())

    kinApi.listMyKin.mockResolvedValue(ok([KIN, { ...KIN, id: 'a1', displayName: 'Andris' }]))
    fireEvent.click(button('Add as friend'))
    await waitFor(() => expect(toast()).toHaveTextContent('You and Andris are now friends.'))
    expect(requestsApi.answerKinRequest).toHaveBeenCalledWith('a1', true)
    expect(screen.queryByText('Andris invited you to be friends')).toBeNull()
    expect(await within(screen.getByRole('list')).findByText('Andris')).toBeVisible()
  })

  it('Decline answers the request silently', async () => {
    sessionStorage.setItem(PENDING_KIN_STORAGE_KEY, 'K7QM4XPD')
    requestsApi.answerKinRequest.mockResolvedValue(ok('declined'))
    renderAt('/friends')
    await screen.findByText('Andris invited you to be friends')
    fireEvent.click(button('Decline'))
    await waitFor(() => expect(toast()).toHaveTextContent("Declined. Andris isn't told."))
    expect(requestsApi.answerKinRequest).toHaveBeenCalledWith('a1', false)
    expect(screen.queryByText('Andris invited you to be friends')).toBeNull()
  })

  it('says so when the rider had asked the inviter already: friends at once', async () => {
    sessionStorage.setItem(PENDING_KIN_STORAGE_KEY, 'K7QM4XPK')
    kinApi.openKinInvite.mockResolvedValue(ok(opened('kin')))
    renderAt('/friends')
    expect(await screen.findByText('You and Andris are now friends.')).toBeVisible()
    fireEvent.click(button('OK'))
    expect(screen.queryByText('You and Andris are now friends.')).toBeNull()
  })

  it('catches a code of the wrong shape without asking the database', async () => {
    renderAt('/friends?tab=find')
    await titled('Friends')
    typeCode('K7QM-4XP0')
    fireEvent.click(button('Look it up'))
    expect(
      screen.getByText('An invite code has 8 letters and numbers, like K7QM-4XPA.'),
    ).toBeVisible()
    expect(kinApi.openKinInvite).not.toHaveBeenCalled()
  })

  it('opens a typed code, in any case and with a dash', async () => {
    renderAt('/friends?tab=find')
    await titled('Friends')
    typeCode('k7qm-4xpe')
    fireEvent.click(button('Look it up'))
    expect(await screen.findByText('Andris invited you to be friends')).toBeVisible()
    expect(kinApi.openKinInvite).toHaveBeenCalledWith('K7QM4XPE')
  })

  it.each([
    ['invalid', 'K7QM4XPF', /This invite doesn't work/],
    ['own', 'K7QM4XPG', "That's your own invite. Send it to the rider you want to add."],
    ['alreadyKin', 'K7QM4XPH', 'You and Andris are already friends.'],
    ['tooManyTries', 'K7QM4XPJ', "Too many codes that didn't work. Wait an hour, then try again."],
  ] as const)('explains a %s code', async (result, code, text) => {
    kinApi.openKinInvite.mockResolvedValue(ok(opened(result)))
    renderAt('/friends?tab=find')
    await titled('Friends')
    typeCode(code)
    fireEvent.click(button('Look it up'))
    expect(await screen.findByText(text)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Add as friend' })).toBeNull()
    fireEvent.click(button('OK'))
    expect(screen.queryByText(text)).toBeNull()
  })
})

describe('removing a friend', () => {
  it('needs a second tap, then removes them for both', async () => {
    renderAt('/friends')
    await screen.findByText('Elīna')
    fireEvent.click(button('Remove Elīna from your friends'))
    expect(kinApi.removeKin).not.toHaveBeenCalled()

    kinApi.listMyKin.mockResolvedValue(ok([]))
    fireEvent.click(button('Tap again to remove Elīna from your friends'))
    await waitFor(() => expect(toast()).toHaveTextContent('You and Elīna are no longer friends.'))
    expect(kinApi.removeKin).toHaveBeenCalledWith('k1')
    expect(await screen.findByText('No friends yet. Invite a rider you know.')).toBeVisible()
  })
})
