import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/router'
import type { AuthUser } from '../../lib/api/auth'
import type { MyProfile } from '../../lib/api/profile'

// Signed in (or not) as the test decides; the profile calls are faked.
const fake = vi.hoisted(() => ({ user: null as AuthUser | null }))
vi.mock('../../lib/api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api/auth')>()),
  onAuthChange: (listener: (user: AuthUser | null) => void) => {
    listener(fake.user)
    return () => {}
  },
}))
const profileApi = vi.hoisted(() => ({
  getMyProfile: vi.fn(),
  setHandle: vi.fn(),
  answerFindMe: vi.fn(),
}))
vi.mock('../../lib/api/profile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api/profile')>()),
  ...profileApi,
}))

const RIDER: AuthUser = { id: 'u1', email: 'rider@road.lv', providers: ['email'] }
/** A new rider: generated @handle, never asked. */
const NEW_RIDER: MyProfile = {
  id: 'u1',
  displayName: 'Rider',
  handle: 'rider_k7qm4x',
  handleChangedAt: null,
  bikesVisibility: 'nobody',
  ridesVisibility: 'nobody',
  hideRideEnds: true,
  avatarPath: null,
  profileVisibility: 'private',
  questProgressVisibility: 'kin',
  findableBy: 'link',
  findMeAskedAt: null,
  ageConfirmedAt: '2026-12-02T09:00:00Z',
  directMessages: true,
}

function renderAt(path = '/settings') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

const card = () => screen.findByRole('dialog', { name: /nickname|find you by name/ })
const nav = () => screen.getByRole('navigation', { name: 'Main', hidden: true })
const handleField = () => screen.getByRole('textbox', { name: 'Nickname' })
const yes = () => screen.getByRole('button', { name: 'Yes, find me by name' })
const onlyHandle = () => screen.getByRole('button', { name: 'Only by my nickname or QR' })
/** The card itself (the shared bottom sheet is a dialog too, closed and inert). */
const askOnce = () => document.querySelector('.ask-once')
const toastText = () => document.querySelector('.toast-region')?.textContent

beforeEach(() => {
  fake.user = RIDER
  profileApi.getMyProfile.mockReset().mockResolvedValue({ ok: true, value: NEW_RIDER })
  profileApi.setHandle
    .mockReset()
    .mockImplementation((handle: string) => Promise.resolve({ ok: true, value: handle }))
  profileApi.answerFindMe
    .mockReset()
    .mockImplementation((findMe: boolean) =>
      Promise.resolve({ ok: true, value: findMe ? 'everyone' : 'link' }),
    )
})

describe('Ask once (D13)', () => {
  it('covers the screen and the tab bar after sign-in; the SOS pill stays', async () => {
    renderAt()
    const dialog = await card()
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent(
      'Pick your nickname',
    )
    expect(dialog).toHaveTextContent('Step 1 of 2')
    expect(handleField()).toHaveValue('rider_k7qm4x')
    expect(nav()).toHaveClass('is-hidden')
    expect(document.querySelector('main')).toHaveAttribute('inert')
    expect(screen.getByRole('button', { name: 'SOS, get help' })).toBeVisible()
  })

  it('keeps the generated nickname when the rider just continues', async () => {
    renderAt()
    await card()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Can riders find you by name?' }),
    ).toHaveFocus()
    expect(profileApi.setHandle).not.toHaveBeenCalled()
    expect(askOnce()).toHaveTextContent('Step 2 of 2')
  })

  it('saves a picked nickname, and says why one is refused', async () => {
    profileApi.setHandle.mockResolvedValueOnce({ ok: false, error: 'handleTaken' })
    renderAt()
    await card()
    fireEvent.change(handleField(), { target: { value: '@Martins.O' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('That nickname is taken.')
    expect(profileApi.setHandle).toHaveBeenLastCalledWith('martins.o')
    expect(handleField()).toHaveFocus()

    fireEvent.change(handleField(), { target: { value: 'martins.o2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('heading', { level: 2, name: 'Can riders find you by name?' })
    expect(profileApi.setHandle).toHaveBeenLastCalledWith('martins.o2')
  })

  it('refuses a handle of the wrong form without asking the database', async () => {
    renderAt()
    await card()
    fireEvent.change(handleField(), { target: { value: '1x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('A nickname needs 3–20 characters')
    expect(profileApi.setHandle).not.toHaveBeenCalled()
  })

  it('offers two equal answers with nothing chosen in advance', async () => {
    profileApi.getMyProfile.mockResolvedValue({
      ok: true,
      value: { ...NEW_RIDER, handle: 'martins.o', handleChangedAt: '2026-12-01T10:00:00Z' },
    })
    renderAt()
    const dialog = await card()
    // A rider who already picked a handle gets only the question.
    expect(dialog).toHaveTextContent('Welcome to RoadKin')
    expect(dialog).not.toHaveTextContent('Step')
    expect(yes().className).toBe(onlyHandle().className)
    expect(yes()).toHaveClass('btn-ghost')
    expect(within(dialog).queryByRole('radio')).toBeNull()
    expect(yes()).not.toHaveAttribute('aria-pressed')
  })

  it.each([
    ['Yes, find me by name', true],
    ['Only by my nickname or QR', false],
  ])('"%s" saves the answer and hands the app back', async (name, findMe) => {
    renderAt()
    await card()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name }))
    await waitFor(() => expect(askOnce()).toBeNull())
    expect(profileApi.answerFindMe).toHaveBeenCalledWith(findMe)
    expect(toastText()).toBe('Saved. You can change it in Settings › Privacy.')
    expect(nav()).not.toHaveClass('is-hidden')
    expect(document.querySelector('main')).not.toHaveAttribute('inert')
  })

  it('closing means "only by my nickname or QR", and keeps the generated handle', async () => {
    renderAt()
    await card()
    fireEvent.click(within(askOnce() as HTMLElement).getByRole('button', { name: 'Close' }))
    expect(askOnce()).toBeNull()
    expect(profileApi.answerFindMe).toHaveBeenCalledWith(false)
    expect(profileApi.setHandle).not.toHaveBeenCalled()
  })

  it('Escape closes it too', async () => {
    renderAt()
    const dialog = await card()
    fireEvent.keyDown(within(dialog).getByRole('heading', { level: 2 }), { key: 'Escape' })
    expect(askOnce()).toBeNull()
    expect(profileApi.answerFindMe).toHaveBeenCalledWith(false)
  })

  it('stays when the answer can not be saved, and says why', async () => {
    profileApi.answerFindMe.mockResolvedValueOnce({ ok: false, error: 'network' })
    renderAt()
    await card()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, find me by name' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection.')
    expect(askOnce()).toBeVisible()

    fireEvent.click(yes())
    await waitFor(() => expect(askOnce()).toBeNull())
  })

  it('is asked once a visit: after closing, other screens open without it', async () => {
    const router = renderAt()
    await card()
    fireEvent.click(within(askOnce() as HTMLElement).getByRole('button', { name: 'Close' }))
    await router.navigate('/settings/privacy')
    await screen.findByRole('heading', { level: 1, name: 'Privacy' })
    expect(askOnce()).toBeNull()
  })

  it('does not show for a rider who was asked', async () => {
    profileApi.getMyProfile.mockResolvedValue({
      ok: true,
      value: { ...NEW_RIDER, findMeAskedAt: '2026-12-02T09:00:00Z' },
    })
    renderAt()
    await screen.findByRole('heading', { level: 1, name: 'Settings' })
    await waitFor(() => expect(profileApi.getMyProfile).toHaveBeenCalled())
    expect(askOnce()).toBeNull()
  })

  it('does not ask a guest', async () => {
    fake.user = null
    renderAt()
    await screen.findByRole('heading', { level: 1, name: 'Settings' })
    expect(askOnce()).toBeNull()
  })
})
