import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/router'
import type { AuthUser } from '../lib/api/auth'
import { setGuest } from '../features/auth/guest'
import { resetMainBikeForTests } from '../features/garage/mainBike'
import type { Bike } from '../lib/api/garage'
import type { MyProfile } from '../lib/api/profile'
import type { ServiceRow } from '../lib/api/service'

// Signed in (or not) as the test decides; the profile and password calls are faked.
const fake = vi.hoisted(() => ({ user: null as AuthUser | null }))
const authApi = vi.hoisted(() => ({
  sendPasswordResetCode: vi.fn(),
  resetPassword: vi.fn(),
}))
vi.mock('../lib/api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/auth')>()),
  ...authApi,
  onAuthChange: (listener: (user: AuthUser | null) => void) => {
    listener(fake.user)
    return () => {}
  },
}))
const profileApi = vi.hoisted(() => ({ getMyProfile: vi.fn(), savePrivacy: vi.fn() }))
vi.mock('../lib/api/profile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/profile')>()),
  ...profileApi,
}))

// Nothing published, nothing under way: the Quest tab knows at once.
vi.mock('../lib/api/quests', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/quests')>()),
  publishedQuests: async () => ({ ok: true, value: [] }),
}))
vi.mock('../lib/api/checkins', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/checkins')>()),
  myActiveQuests: async () => ({ ok: true, value: [] }),
}))

const garageApi = vi.hoisted(() => ({ getMainBike: vi.fn() }))
vi.mock('../lib/api/garage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/garage')>()),
  ...garageApi,
}))
const serviceApi = vi.hoisted(() => ({ getBikeService: vi.fn() }))
vi.mock('../lib/api/service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/service')>()),
  ...serviceApi,
}))

const RIDER: AuthUser = { id: 'u1', email: 'rider@road.lv', providers: ['email'] }
const PROFILE: MyProfile = {
  id: 'u1',
  displayName: 'Mārtiņš',
  handle: 'martins.o',
  handleChangedAt: null,
  bikesVisibility: 'nobody',
  ridesVisibility: 'nobody',
  hideRideEnds: true,
  avatarPath: null,
  profileVisibility: 'private',
  questProgressVisibility: 'kin',
  findableBy: 'link',
  findMeAskedAt: '2026-12-02T09:00:00Z',
  ageConfirmedAt: '2026-12-02T09:00:00Z',
  directMessages: true,
}

function renderAt(...entries: string[]) {
  const router = createMemoryRouter(routes, { initialEntries: entries })
  render(<RouterProvider router={router} />)
  return router
}

const BIKE: Bike = {
  id: 'b1',
  manufacturer: 'Honda',
  model: 'Africa Twin',
  type: 'adventure',
  cc: 1084,
  isMain: true,
  createdAt: '2026-12-08T10:00:00Z',
  photos: [],
  odometerKm: 15700,
}
const OIL: ServiceRow = {
  id: 's1',
  kind: 'oil',
  name: null,
  lastDoneOn: '2026-06-01',
  lastDoneKm: 10000,
  intervalKm: 6000,
  intervalMonths: 12,
  status: { due: 'soon', dueKm: 16000, dueOn: '2027-06-01', kmLeft: 300, daysLeft: 175 },
}

const titled = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const link = (name: string | RegExp) => screen.getByRole('link', { name })
const toast = () => document.querySelector('.toast-region')

beforeEach(() => {
  fake.user = RIDER
  profileApi.getMyProfile.mockReset().mockResolvedValue({ ok: true, value: PROFILE })
  profileApi.savePrivacy.mockReset().mockResolvedValue({ ok: true, value: undefined })
  authApi.sendPasswordResetCode.mockReset().mockResolvedValue({ ok: true })
  authApi.resetPassword.mockReset().mockResolvedValue({ ok: true })
  garageApi.getMainBike.mockReset().mockResolvedValue({ ok: true, value: BIKE })
  serviceApi.getBikeService
    .mockReset()
    .mockResolvedValue({ ok: true, value: { items: [OIL], odometerCheck: false } })
  localStorage.clear()
  resetMainBikeForTests()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Home', () => {
  it('greets the rider, shows the main bike with its next service, then Friends, Progress and Awards, Settings', async () => {
    const router = renderAt('/')
    await titled('Hi, Mārtiņš')
    expect(link('Account and profile')).toHaveAttribute('href', '/settings/account')
    const garage = await screen.findByRole('link', { name: /Honda Africa Twin/ })
    expect(garage).toHaveAttribute('href', '/garage')
    expect(garage).toHaveTextContent('Service soon')
    expect(garage).toHaveTextContent('Next: Oil · in about 300 km')
    expect(serviceApi.getBikeService).toHaveBeenCalledWith('b1')
    // The Ride button shows the main bike's type (D41).
    const ride = within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', {
      name: 'Ride',
    })
    await waitFor(() =>
      expect(ride.querySelector('use')).toHaveAttribute(
        'href',
        expect.stringContaining('bike-adventure'),
      ),
    )
    expect(link('Friends')).toHaveAttribute('href', '/friends')
    expect(link('Progress and Awards')).toHaveAttribute('href', '/progress')
    fireEvent.click(link('Settings'))
    await titled('Settings')
    expect(router.state.location.pathname).toBe('/settings')
  })

  it('a bike with nothing counted yet says how to see what is next', async () => {
    serviceApi.getBikeService.mockResolvedValue({
      ok: true,
      value: { items: [], odometerCheck: false },
    })
    renderAt('/')
    const garage = await screen.findByRole('link', { name: /Honda Africa Twin/ })
    expect(garage).toHaveTextContent("Add service reminders to see what's next")
    expect(garage).not.toHaveTextContent('All good')
  })

  it('without bikes, and for guests, the card asks to add a bike', async () => {
    garageApi.getMainBike.mockResolvedValue({ ok: true, value: null })
    renderAt('/')
    expect(await screen.findByRole('link', { name: /Add your bike/ })).toHaveAttribute(
      'href',
      '/garage',
    )
  })

  it('guests see the title Home and the same card', async () => {
    fake.user = null
    setGuest(true)
    renderAt('/')
    await titled('Home')
    expect(link(/Add your bike/)).toHaveAttribute('href', '/garage')
    expect(garageApi.getMainBike).not.toHaveBeenCalled()
  })
})

describe('Settings', () => {
  it('lists only the sections that work, the language with its current value', async () => {
    renderAt('/settings')
    await titled('Settings')
    const rows = screen.getAllByRole('link').filter((row) => row.closest('.row-list'))
    expect(rows.map((row) => row.textContent)).toEqual([
      'Account and profile',
      'Privacy',
      'SOS and emergency',
      'Notifications',
      'Units and languageEnglish',
      'Help and support',
      'About',
    ])
  })

  it('Units and language switches the language', async () => {
    renderAt('/settings/language')
    await titled('Units and language')
    const group = screen.getByRole('group', { name: 'App language' })
    expect(within(group).getByRole('button', { name: 'EN English' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('About shows the version and the licences', async () => {
    renderAt('/settings/about')
    await titled('About')
    expect(screen.getByText('Version').parentElement).toHaveTextContent(__APP_VERSION__)
    const credits = [
      [/© OpenStreetMap contributors/, 'https://www.openstreetmap.org/copyright'],
      [/OpenFreeMap/, 'https://openfreemap.org/'],
      [/© OpenMapTiles/, 'https://www.openmaptiles.org/'],
      [/GeoNames/, 'https://www.geonames.org/'],
    ] as const
    for (const [name, href] of credits) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', href)
    }
    expect(screen.getByText(/SIL Open Font License/)).toBeVisible()
  })
})

describe('Privacy', () => {
  it('shows who sees what, each opening its own choice', async () => {
    const router = renderAt('/settings', '/settings/privacy')
    await titled('Privacy')
    expect(await screen.findByRole('link', { name: /My profile/ })).toHaveTextContent(
      'My profileMe and my friends',
    )
    expect(link(/My quests and badges/)).toHaveTextContent('My quests and badgesMy friends')
    expect(link(/Who can find me/)).toHaveTextContent('Who can find meOnly by my nickname or QR')
    // Not until live location exists (D39).
    expect(screen.queryByText(/location/i)).toBeNull()

    fireEvent.click(link(/Who can find me/))
    await titled('Who can find me')
    expect(router.state.location.pathname).toBe('/settings/privacy/find')
  })

  it('a pick is saved at once', async () => {
    renderAt('/settings/privacy', '/settings/privacy/quests')
    await titled('My quests and badges')
    const group = await screen.findByRole('group', { name: 'My quests and badges' })
    expect(within(group).getAllByRole('radio')).toHaveLength(3)
    expect(within(group).getByRole('radio', { name: /My friends/ })).toBeChecked()

    await act(async () => fireEvent.click(within(group).getByRole('radio', { name: /All riders/ })))
    expect(profileApi.savePrivacy).toHaveBeenCalledWith('u1', {
      questProgressVisibility: 'everyone',
    })
    expect(within(group).getByRole('radio', { name: /All riders/ })).toBeChecked()
    await waitFor(() => expect(toast()).toHaveTextContent('Saved.'))
  })

  it('a pick that could not be saved goes back to the saved choice, and says why', async () => {
    profileApi.savePrivacy.mockResolvedValue({ ok: false, error: 'network' })
    renderAt('/settings/privacy/profile')
    const group = await screen.findByRole('group', { name: 'My profile' })
    await act(async () =>
      fireEvent.click(within(group).getByRole('radio', { name: /Signed-in riders/ })),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection.')
    expect(within(group).getByRole('radio', { name: /Me and my friends/ })).toBeChecked()
  })

  it('offline: the choices wait for a connection', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    renderAt('/settings/privacy/find')
    const group = await screen.findByRole('group', { name: 'Who can find me' })
    expect(group).toBeDisabled()
    expect(screen.getByText('Changing this needs a connection.')).toBeVisible()
  })

  it('opened directly, Back goes to Privacy', async () => {
    const router = renderAt('/settings/privacy/find')
    await titled('Who can find me')
    fireEvent.click(button('Back'))
    await titled('Privacy')
    expect(router.state.location.pathname).toBe('/settings/privacy')
  })

  it('a guest is asked to sign in', async () => {
    fake.user = null
    renderAt('/settings/privacy')
    expect(await screen.findByText('Sign in to choose who sees what.')).toBeVisible()
    expect(profileApi.getMyProfile).not.toHaveBeenCalled()
  })
})

describe('Password', () => {
  async function openPassword() {
    const router = renderAt('/settings/account', '/settings/password')
    await titled('Change password')
    return router
  }

  it('emails a code, then saves the new password and goes back', async () => {
    const router = await openPassword()
    expect(screen.getByText(/We'll email a code to rider@road\.lv/)).toBeVisible()
    await act(async () => fireEvent.click(button('Email me a code')))
    expect(authApi.sendPasswordResetCode).toHaveBeenCalledWith('rider@road.lv')

    fireEvent.change(screen.getByLabelText('Code from the email'), {
      target: { value: '123 456' },
    })
    fireEvent.change(screen.getByLabelText('New password (at least 8 characters)'), {
      target: { value: 'twisties-2027' },
    })
    await act(async () => fireEvent.click(button('Save new password')))
    expect(authApi.resetPassword).toHaveBeenCalledWith('rider@road.lv', '123456', 'twisties-2027')
    await titled('Account and profile')
    expect(router.state.location.pathname).toBe('/settings/account')
    expect(toast()).toHaveTextContent('Password changed.')
  })

  it('a wrong code is explained and the form stays', async () => {
    authApi.resetPassword.mockResolvedValue({ ok: false, error: 'invalidCode' })
    await openPassword()
    await act(async () => fireEvent.click(button('Email me a code')))
    fireEvent.change(screen.getByLabelText('Code from the email'), {
      target: { value: '000000' },
    })
    fireEvent.change(screen.getByLabelText('New password (at least 8 characters)'), {
      target: { value: 'twisties-2027' },
    })
    await act(async () => fireEvent.click(button('Save new password')))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That code is wrong or has expired. Ask for a new one.',
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Change password' })).toBeVisible()
  })

  it('a rider who signs in with Google learns a password adds email sign-in', async () => {
    fake.user = { ...RIDER, providers: ['google'] }
    await openPassword()
    expect(
      screen.getByText(
        'You sign in with Google. With a password you can also sign in with your email.',
      ),
    ).toBeVisible()
  })

  it('a guest is asked to sign in', async () => {
    fake.user = null
    renderAt('/settings/password')
    expect(await screen.findByText('Sign in to change your password.')).toBeVisible()
  })
})

describe('the other tabs', () => {
  it('Quest offers the two kinds of quest, Challenges, and says what is still coming (M9 task 4)', async () => {
    renderAt('/quest')
    await titled('Quest')
    const heading = await screen.findByRole('heading', { level: 2, name: 'Take a quest' })
    const take = heading.closest('section')!
    expect(within(take).getByRole('link', { name: 'Thematic' })).toHaveAttribute(
      'href',
      '/quest/thematic',
    )
    expect(within(take).getByRole('link', { name: 'Partners' })).toHaveAttribute(
      'href',
      '/quest/partners',
    )
    expect(screen.getByText('Create own quest').closest('p')).toHaveTextContent('Coming soon')
    // Friend challenges (M11 task 2).
    expect(screen.getByRole('link', { name: /^Challenges/ })).toHaveAttribute(
      'href',
      '/quest/challenges',
    )
  })

  it('/map has its layers, and no riders or radar among them (M12 tasks 5 and 6, D30, D44)', async () => {
    renderAt('/map')
    await titled('Map')
    const layers = within(screen.getByRole('group', { name: 'Layers' }))
    expect(layers.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Road reports',
      'Garages',
      'Food',
      'Fuel',
      'Views',
      'Quest stops',
    ])
  })

  it('/pitstop shows Top as a podium of quests, routes or riders, then Services (M12 tasks 2 and 4)', async () => {
    renderAt('/pitstop')
    await titled('Pitstop')
    const headings = screen.getAllByRole('heading', { level: 2 })
    expect(headings.map((heading) => heading.textContent)).toEqual(['Top', 'Services'])
    const top = headings[0]!.closest('section')!
    const chips = within(top).getAllByRole('button')
    expect(chips.map((chip) => chip.textContent)).toEqual(['Quests', 'Routes', 'Riders'])
    for (const [index, list] of ['quests', 'routes', 'bikers'].entries()) {
      fireEvent.click(chips[index]!)
      expect(chips[index]).toHaveAttribute('aria-pressed', 'true')
      expect(within(top).getByRole('link', { name: 'See all' })).toHaveAttribute(
        'href',
        `/pitstop/top/${list}`,
      )
    }
  })
})
