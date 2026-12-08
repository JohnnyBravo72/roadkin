import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/router'
import type { AuthUser } from '../lib/api/auth'
import type { MyProfile } from '../lib/api/profile'

// Signed in (or not) as the test decides; the profile API and the photo maker are faked.
const fake = vi.hoisted(() => ({ user: null as AuthUser | null }))
vi.mock('../lib/api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/auth')>()),
  onAuthChange: (listener: (user: AuthUser | null) => void) => {
    listener(fake.user)
    return () => {}
  },
}))
const profileApi = vi.hoisted(() => ({
  getMyProfile: vi.fn(),
  saveMyProfile: vi.fn(),
  setHandle: vi.fn(),
  avatarUrl: vi.fn(),
}))
vi.mock('../lib/api/profile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/profile')>()),
  ...profileApi,
}))
const image = vi.hoisted(() => ({ makeAvatar: vi.fn() }))
vi.mock('../lib/image/avatarImage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/image/avatarImage')>()),
  ...image,
}))

const RIDER: AuthUser = { id: 'u1', email: 'rider@road.lv', providers: ['email'] }
const PROFILE: MyProfile = {
  id: 'u1',
  displayName: 'Mārtiņš',
  handle: 'rider_k7qm4x',
  handleChangedAt: null,
  bikeModel: 'Adventure tourer',
  fuelRangeKm: 420,
  avatarPath: 'u1/avatar-1764000000000.webp',
  profileVisibility: 'private',
  questProgressVisibility: 'kin',
  findableBy: 'link',
  findMeAskedAt: '2026-12-02T09:00:00Z',
}
const NEW_IMAGE = { blob: new Blob(['webp'], { type: 'image/webp' }), extension: 'webp' }

function renderAt(...entries: string[]) {
  const router = createMemoryRouter(routes, { initialEntries: entries })
  render(<RouterProvider router={router} />)
  return router
}

const titled = (name: string) => screen.findByRole('heading', { level: 1, name })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const field = (label: string) => screen.getByLabelText(label)
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } })
const toast = () => document.querySelector('.toast-region')
const photoInput = () => document.querySelector<HTMLInputElement>('input[type="file"]')!

/** Opens Edit profile from Account and profile, so Back and Save return there. */
async function openEditor() {
  const router = renderAt('/settings/account', '/settings/profile')
  await titled('Edit profile')
  await screen.findByLabelText('Name')
  return router
}

function save() {
  fireEvent.click(button('Save'))
}

beforeEach(() => {
  fake.user = RIDER
  profileApi.getMyProfile.mockReset().mockResolvedValue({ ok: true, value: PROFILE })
  profileApi.saveMyProfile
    .mockReset()
    .mockImplementation(async (_current: MyProfile, fields: object) => ({
      ok: true,
      value: { ...PROFILE, ...fields },
    }))
  profileApi.setHandle
    .mockReset()
    .mockImplementation(async (handle: string) => ({ ok: true, value: handle }))
  profileApi.avatarUrl.mockReset().mockResolvedValue('blob:stored-photo')
  image.makeAvatar.mockReset().mockResolvedValue({ ok: true, image: NEW_IMAGE })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Account and profile', () => {
  it("shows the rider's photo, name, @handle, motorcycle and who sees the profile; Edit profile opens the editor", async () => {
    const router = renderAt('/settings/account')
    expect(await screen.findByRole('heading', { level: 2, name: 'Mārtiņš' })).toBeVisible()
    expect(screen.getByText('@rider_k7qm4x')).toBeVisible()
    expect(screen.getByText('Adventure tourer')).toBeVisible()
    expect(screen.getByText('Only you and your friends see your profile')).toBeVisible()
    await waitFor(() =>
      expect(document.querySelector('.profile-card img')).toHaveAttribute(
        'src',
        'blob:stored-photo',
      ),
    )
    expect(profileApi.avatarUrl).toHaveBeenCalledWith(PROFILE.avatarPath)

    fireEvent.click(screen.getByRole('link', { name: 'Edit profile' }))
    await titled('Edit profile')
    expect(router.state.location.pathname).toBe('/settings/profile')
  })

  it('shows how the account signs in, with the email', async () => {
    renderAt('/settings/account')
    await titled('Account and profile')
    expect(screen.getByText('Login').parentElement).toHaveTextContent('LoginEmailrider@road.lv')
  })

  it.each([
    [['google'], 'Google'],
    [['email', 'google'], 'Email and Google'],
  ])('signing in with %j shows %j', async (providers, method) => {
    fake.user = { ...RIDER, providers }
    renderAt('/settings/account')
    await titled('Account and profile')
    expect(screen.getByText('Login').parentElement).toHaveTextContent(`Login${method}rider@road.lv`)
  })

  it('a new profile invites the rider to fill it in', async () => {
    profileApi.getMyProfile.mockResolvedValue({
      ok: true,
      value: { ...PROFILE, displayName: null, bikeModel: null, avatarPath: null },
    })
    renderAt('/settings/account')
    expect(await screen.findByRole('heading', { level: 2, name: 'No name yet' })).toBeVisible()
    expect(
      screen.getByText('Add your name, photo and motorcycle so other riders know who you are.'),
    ).toBeVisible()
  })

  it('a profile that did not load can be tried again', async () => {
    profileApi.getMyProfile.mockResolvedValueOnce({ ok: false, error: 'unknown' })
    renderAt('/settings/account')
    expect(await screen.findByRole('alert')).toHaveTextContent("Your profile didn't load.")
    fireEvent.click(button('Try again'))
    expect(await screen.findByRole('heading', { level: 2, name: 'Mārtiņš' })).toBeVisible()
  })

  it('guests have no profile card', async () => {
    fake.user = null
    renderAt('/settings/account')
    await titled('Account and profile')
    expect(screen.getByText("You're looking around as a guest.")).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Edit profile' })).toBeNull()
    expect(profileApi.getMyProfile).not.toHaveBeenCalled()
  })
})

describe('Edit profile', () => {
  it('starts from the saved profile', async () => {
    await openEditor()
    expect(field('Name')).toHaveValue('Mārtiņš')
    expect(field('Motorcycle')).toHaveValue('Adventure tourer')
    expect(field('Range on a full tank')).toHaveValue('420')
    expect(field('@handle')).toHaveValue('rider_k7qm4x')
    expect(field('@handle')).toHaveAccessibleDescription(/^Pick your own/)
    // Privacy settings live in Settings › Privacy; the location setting is hidden (D39).
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.getByRole('img', { name: 'Your photo' })).toBeVisible()
  })

  it('saves tidied fields, then goes back to Account and profile', async () => {
    const router = await openEditor()
    type('Name', '  Mārtiņš \t Ozols ')
    type('Motorcycle', '   ')
    type('Range on a full tank', '380')
    save()

    await titled('Account and profile')
    expect(profileApi.saveMyProfile).toHaveBeenCalledWith(
      PROFILE,
      { displayName: 'Mārtiņš Ozols', bikeModel: null, fuelRangeKm: 380 },
      { kind: 'keep' },
    )
    // The @handle didn't change, so it isn't picked again.
    expect(profileApi.setHandle).not.toHaveBeenCalled()
    expect(toast()).toHaveTextContent('Profile saved.')
    expect(router.state.location.pathname).toBe('/settings/account')
  })

  it('a new @handle is picked first, then the rest is saved', async () => {
    await openEditor()
    type('@handle', ' @Martins.O ')
    save()
    await titled('Account and profile')
    expect(profileApi.setHandle).toHaveBeenCalledWith('martins.o')
    expect(profileApi.saveMyProfile).toHaveBeenCalledWith(
      expect.objectContaining({ handle: 'martins.o' }),
      expect.anything(),
      { kind: 'keep' },
    )
  })

  it('an @handle in the wrong form is explained and nothing is saved', async () => {
    await openEditor()
    type('@handle', '1rider')
    save()
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Use 3–20 letters a–z/)
    expect(field('@handle')).toHaveFocus()
    expect(field('@handle')).toHaveAttribute('aria-invalid', 'true')
    expect(profileApi.setHandle).not.toHaveBeenCalled()
    expect(profileApi.saveMyProfile).not.toHaveBeenCalled()
  })

  it('an @handle the database refuses is explained and nothing else is saved', async () => {
    profileApi.setHandle.mockResolvedValue({ ok: false, error: 'handleTaken' })
    await openEditor()
    type('@handle', 'roadie')
    save()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That @handle is taken. Choose another one.',
    )
    expect(field('@handle')).toHaveFocus()
    expect(profileApi.saveMyProfile).not.toHaveBeenCalled()
  })

  it('an @handle picked less than 30 days ago is shown with the day it can change', async () => {
    profileApi.getMyProfile.mockResolvedValue({
      ok: true,
      value: { ...PROFILE, handle: 'martins.o', handleChangedAt: new Date().toISOString() },
    })
    await openEditor()
    expect(field('@handle')).toHaveAttribute('readonly')
    expect(field('@handle')).toHaveAccessibleDescription(
      /^You can change it again on \d{1,2} \w+\.$/,
    )
  })

  it('only digits go into the fuel range; out of range is explained and not saved', async () => {
    await openEditor()
    type('Range on a full tank', '25o0 km')
    expect(field('Range on a full tank')).toHaveValue('250')
    type('Range on a full tank', '2500')
    save()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter a range from 1 to 2000 km, or leave it empty.',
    )
    expect(field('Range on a full tank')).toHaveFocus()
    expect(field('Range on a full tank')).toHaveAttribute('aria-invalid', 'true')
    expect(profileApi.saveMyProfile).not.toHaveBeenCalled()
  })

  it('a chosen photo is previewed and saved with the profile', async () => {
    await openEditor()
    const file = new File(['jpeg'], 'ride.jpg', { type: 'image/jpeg' })
    fireEvent.change(photoInput(), { target: { files: [file] } })
    await waitFor(() => expect(image.makeAvatar).toHaveBeenCalledWith(file))
    await waitFor(() =>
      expect(screen.getByRole('img', { name: 'Your photo' }).querySelector('img')).toHaveAttribute(
        'src',
        expect.stringMatching(/^blob:test\//),
      ),
    )
    save()
    await titled('Account and profile')
    expect(profileApi.saveMyProfile).toHaveBeenCalledWith(
      PROFILE,
      expect.anything(),
      expect.objectContaining({ kind: 'new', image: NEW_IMAGE }),
    )
  })

  it('Save waits while a chosen photo is still being made, so it is never left out', async () => {
    let finish: (result: unknown) => void = () => {}
    image.makeAvatar.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    await openEditor()
    fireEvent.change(photoInput(), {
      target: { files: [new File(['jpeg'], 'ride.jpg', { type: 'image/jpeg' })] },
    })
    expect(button('Save')).toBeDisabled()
    expect(button('Change photo')).toBeDisabled()

    await act(async () => finish({ ok: true, image: NEW_IMAGE }))
    expect(button('Save')).toBeEnabled()
    save()
    await titled('Account and profile')
    expect(profileApi.saveMyProfile).toHaveBeenCalledWith(
      PROFILE,
      expect.anything(),
      expect.objectContaining({ kind: 'new', image: NEW_IMAGE }),
    )
  })

  it('a photo that cannot be used is explained; the saved one stays', async () => {
    image.makeAvatar.mockResolvedValue({ ok: false, error: 'photoUnreadable' })
    await openEditor()
    fireEvent.change(photoInput(), {
      target: { files: [new File(['?'], 'photo.heic', { type: 'image/heic' })] },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "We couldn't open that photo. Choose another one, or save it as JPEG first.",
    )
    save()
    await titled('Account and profile')
    expect(profileApi.saveMyProfile).toHaveBeenCalledWith(PROFILE, expect.anything(), {
      kind: 'keep',
    })
  })

  it('Remove photo shows the helmet and removes the photo on Save', async () => {
    await openEditor()
    fireEvent.click(button('Remove photo'))
    expect(screen.getByRole('img', { name: 'No photo yet' })).toBeVisible()
    expect(button('Choose photo')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Remove photo' })).toBeNull()
    save()
    await titled('Account and profile')
    expect(profileApi.saveMyProfile).toHaveBeenCalledWith(PROFILE, expect.anything(), {
      kind: 'remove',
    })
  })

  it('a save that fails is explained and the form stays', async () => {
    profileApi.saveMyProfile.mockResolvedValue({ ok: false, error: 'photoRefused' })
    await openEditor()
    save()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "The photo couldn't be saved. Try again, or choose another one.",
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Edit profile' })).toBeVisible()
    expect(button('Save')).toBeEnabled()
  })

  it('offline: Save waits for a connection', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await openEditor()
    expect(button('Save')).toBeDisabled()
    expect(screen.getByText('Saving needs a connection.')).toBeVisible()
  })

  it('opened directly, Back goes to Account and profile', async () => {
    const router = renderAt('/settings/profile')
    await titled('Edit profile')
    fireEvent.click(button('Back'))
    await titled('Account and profile')
    expect(router.state.location.pathname).toBe('/settings/account')
  })

  it('the old address still opens it', async () => {
    const router = renderAt('/garage/profile')
    await titled('Edit profile')
    expect(router.state.location.pathname).toBe('/settings/profile')
  })

  it('not signed in: asks the rider to sign in', async () => {
    fake.user = null
    const router = renderAt('/settings/profile')
    expect(await screen.findByText('Sign in to make your rider profile.')).toBeVisible()
    expect(profileApi.getMyProfile).not.toHaveBeenCalled()
    await act(async () => fireEvent.click(button('Sign in or create account')))
    expect(router.state.location.pathname).toBe('/sign-in')
  })
})
