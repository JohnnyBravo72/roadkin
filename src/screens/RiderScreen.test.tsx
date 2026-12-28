import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/router'
import type { AuthUser } from '../lib/api/auth'
import type { KinRelationship, RiderCard } from '../lib/api/kinRequests'
import { fireKinChange } from '../test/riderLiveFake'

const fake = vi.hoisted(() => ({ user: null as AuthUser | null }))
vi.mock('../lib/api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/auth')>()),
  onAuthChange: (listener: (user: AuthUser | null) => void) => {
    listener(fake.user)
    return () => {}
  },
}))
const kinApi = vi.hoisted(() => ({ removeKin: vi.fn(), listMyKin: vi.fn() }))
vi.mock('../lib/api/kin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/kin')>()),
  ...kinApi,
}))
const api = vi.hoisted(() => ({
  riderProfile: vi.fn(),
  sendKinRequest: vi.fn(),
  answerKinRequest: vi.fn(),
  withdrawKinRequest: vi.fn(),
  blockRider: vi.fn(),
  unblockRider: vi.fn(),
  myKinRequests: vi.fn(),
  myBlockedRiders: vi.fn(),
}))
vi.mock('../lib/api/kinRequests', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/kinRequests')>()),
  ...api,
}))
const groups = vi.hoisted(() => ({ groupsABlockEnds: vi.fn() }))
vi.mock('../lib/api/groups', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/groups')>()),
  ...groups,
}))
vi.mock('../lib/api/profile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/profile')>()),
  getMyProfile: vi.fn(() => new Promise(() => {})),
  avatarUrl: vi.fn(async () => null),
}))

const ok = <T,>(value: T) => ({ ok: true, value })
const bruno = (relationship: KinRelationship, canRequest = false): RiderCard => ({
  id: 'b1',
  handle: 'bruno.k',
  displayName: 'Bruno',
  avatarPath: null,
  bikeModel: 'MT-07',
  relationship,
  canRequest,
})

function renderAt(entry: string) {
  const router = createMemoryRouter(routes, { initialEntries: [entry] })
  render(<RouterProvider router={router} />)
  return router
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const toast = () => document.querySelector('.toast-region')

beforeEach(() => {
  fake.user = { id: 'u1', email: 'rider@road.lv' }
  api.riderProfile.mockReset().mockResolvedValue(ok(bruno('none', true)))
  api.sendKinRequest.mockReset().mockResolvedValue(ok({ result: 'requested' }))
  api.answerKinRequest.mockReset().mockResolvedValue(ok('kin'))
  api.withdrawKinRequest.mockReset().mockResolvedValue(ok(true))
  api.blockRider.mockReset().mockResolvedValue(ok(true))
  groups.groupsABlockEnds.mockReset().mockResolvedValue(ok([]))
  api.unblockRider.mockReset().mockResolvedValue(ok(true))
  api.myKinRequests.mockReset().mockResolvedValue(ok({ incoming: [], outgoing: [] }))
  api.myBlockedRiders.mockReset().mockResolvedValue(ok([]))
  kinApi.removeKin.mockReset().mockResolvedValue(ok(true))
})

describe('a rider', () => {
  it('shows who they are and sends a request, passing on the nickname they were found by', async () => {
    renderAt('/friends/b1?via=bruno.k')
    expect(await screen.findByRole('heading', { level: 1, name: 'Bruno' })).toBeVisible()
    expect(screen.getByText('@bruno.k')).toBeVisible()
    expect(screen.getByText('MT-07')).toBeVisible()
    expect(api.riderProfile).toHaveBeenCalledWith('b1', 'bruno.k')
    // The title is set in an effect, which can run just after the heading shows.
    await waitFor(() => expect(document.title).toContain('Bruno'))

    api.riderProfile.mockResolvedValue(ok(bruno('requested')))
    fireEvent.click(button('Add friend'))
    await waitFor(() => expect(toast()).toHaveTextContent('Request sent to Bruno.'))
    expect(api.sendKinRequest).toHaveBeenCalledWith('b1', 'bruno.k')
    expect(await screen.findByText('Request sent')).toBeVisible()
    expect(screen.getByText('Your request stays open for 30 days.')).toBeVisible()
  })

  it('says when to ask again after a withdrawal', async () => {
    api.sendKinRequest.mockResolvedValue(ok({ result: 'wait', askAgainAt: '2027-01-04T10:00:00Z' }))
    renderAt('/friends/b1')
    fireEvent.click(await screen.findByRole('button', { name: 'Add friend' }))
    expect(await screen.findByText('You can ask Bruno again from 4 January.')).toBeVisible()
  })

  it('a request already sent offers Withdraw', async () => {
    api.riderProfile.mockResolvedValue(ok(bruno('requested')))
    renderAt('/friends/b1')
    const withdraw = await screen.findByRole('button', { name: 'Withdraw request' })
    // The first tap only says what withdrawing costs (decision P): nothing is sent.
    fireEvent.click(withdraw)
    expect(withdraw).toHaveTextContent('Tap again to withdraw')
    expect(
      screen.getByText(
        "If you withdraw it, you can't ask Bruno again until 30 days after you sent it.",
      ),
    ).toBeVisible()
    expect(api.withdrawKinRequest).not.toHaveBeenCalled()
    // Moving away disarms it.
    fireEvent.blur(withdraw)
    expect(withdraw).toHaveTextContent('Withdraw request')
    expect(screen.getByText('Your request stays open for 30 days.')).toBeVisible()

    fireEvent.click(withdraw)
    fireEvent.click(withdraw)
    await waitFor(() => expect(toast()).toHaveTextContent('Your request to Bruno is withdrawn.'))
    expect(api.withdrawKinRequest).toHaveBeenCalledWith('b1')
  })

  it('a rider who asked offers Accept and Decline', async () => {
    api.riderProfile.mockResolvedValue(ok(bruno('asksYou')))
    renderAt('/friends/b1')
    expect(await screen.findByText('Bruno asked to be your friend.')).toBeVisible()
    fireEvent.click(button('Accept'))
    await waitFor(() => expect(toast()).toHaveTextContent('You and Bruno are now friends.'))
    expect(api.answerKinRequest).toHaveBeenCalledWith('b1', true)
  })

  it('a friend can be removed with a second tap', async () => {
    api.riderProfile.mockResolvedValue(ok(bruno('kin')))
    renderAt('/friends/b1')
    expect(await screen.findByText("You're friends")).toBeVisible()
    fireEvent.click(button('Remove friend'))
    expect(kinApi.removeKin).not.toHaveBeenCalled()
    fireEvent.click(button('Tap again to remove'))
    await waitFor(() => expect(toast()).toHaveTextContent('You and Bruno are no longer friends.'))
    expect(kinApi.removeKin).toHaveBeenCalledWith('b1')
  })

  it('a rider who can’t be asked gets a plain line instead of the button', async () => {
    api.riderProfile.mockResolvedValue(ok(bruno('none', false)))
    renderAt('/friends/b1')
    expect(await screen.findByText("You can't send this rider a request.")).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Add friend' })).toBeNull()
  })

  it('a rider who isn’t available gets one line, whatever the reason', async () => {
    api.riderProfile.mockResolvedValue(ok(null))
    renderAt('/friends/b1')
    expect(
      await screen.findByRole('heading', { level: 1, name: "This rider isn't available." }),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Block this rider' })).toBeNull()
  })

  it('asks again when the Friends lists change elsewhere (live)', async () => {
    renderAt('/friends/b1')
    await screen.findByRole('button', { name: 'Add friend' })
    api.riderProfile.mockResolvedValue(ok(bruno('asksYou')))
    fireKinChange('u1')
    expect(await screen.findByText('Bruno asked to be your friend.')).toBeVisible()
  })
})

describe('blocking', () => {
  it('says what a block does before blocking, then offers Unblock', async () => {
    renderAt('/friends/b1')
    fireEvent.click(await screen.findByRole('button', { name: 'Block this rider' }))
    const sheet = await screen.findByRole('dialog', { name: 'Block Bruno?' })
    expect(sheet).toHaveTextContent(
      "They can't find you, open your profile or your rides, or send you requests. If you're friends, that ends. They aren't told.",
    )
    expect(api.blockRider).not.toHaveBeenCalled()

    api.riderProfile.mockResolvedValue(ok(bruno('blocked')))
    fireEvent.click(screen.getByRole('button', { name: 'Block' }))
    await waitFor(() => expect(toast()).toHaveTextContent('Bruno is blocked.'))
    expect(api.blockRider).toHaveBeenCalledWith('b1')
    await waitFor(() => expect(sheet).not.toHaveClass('is-open'))
    expect(
      await screen.findByText("You blocked this rider. They can't find you or send you requests."),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Block this rider' })).toBeNull()

    api.riderProfile.mockResolvedValue(ok(bruno('none', true)))
    fireEvent.click(button('Unblock'))
    await waitFor(() => expect(toast()).toHaveTextContent('Bruno is unblocked.'))
    expect(api.unblockRider).toHaveBeenCalledWith('b1')
  })

  it('names the groups a block ends a place in, before the rider confirms', async () => {
    groups.groupsABlockEnds.mockResolvedValue(
      ok([
        { groupId: 'g1', name: 'Gaujas līkumi', whoLeaves: 'me' },
        { groupId: 'g2', name: 'Tuvākie', whoLeaves: 'them' },
      ]),
    )
    renderAt('/friends/b1')
    fireEvent.click(await screen.findByRole('button', { name: 'Block this rider' }))
    const sheet = await screen.findByRole('dialog', { name: 'Block Bruno?' })
    expect(
      await screen.findByText("You'll also leave Gaujas līkumi, as you're blocking its owner."),
    ).toBeVisible()
    expect(sheet).toHaveTextContent('Bruno will also leave your group Tuvākie.')
    expect(groups.groupsABlockEnds).toHaveBeenCalledWith('b1')
    expect(screen.getByRole('button', { name: 'Block' })).toBeEnabled()
  })

  it("says what a block does to groups when it can't tell which", async () => {
    groups.groupsABlockEnds.mockResolvedValue({ ok: false, error: 'network' })
    renderAt('/friends/b1')
    fireEvent.click(await screen.findByRole('button', { name: 'Block this rider' }))
    expect(
      await screen.findByText(
        "If you block a group's owner, you leave that group. If you block a member of your own group, they leave it.",
      ),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'Block' })).toBeEnabled()
  })

  it('Cancel blocks nobody', async () => {
    renderAt('/friends/b1')
    fireEvent.click(await screen.findByRole('button', { name: 'Block this rider' }))
    const sheet = await screen.findByRole('dialog', { name: 'Block Bruno?' })
    await waitFor(() => expect(sheet).toHaveClass('is-open'))
    fireEvent.click(button('Cancel'))
    await waitFor(() => expect(sheet).not.toHaveClass('is-open'))
    expect(api.blockRider).not.toHaveBeenCalled()
    expect(toast()).not.toHaveTextContent('Bruno is blocked.')
    expect(screen.getByRole('button', { name: 'Block this rider' })).toBeVisible()
  })
})

describe('Settings › Privacy › Blocked riders', () => {
  it('is linked from Privacy and lists the riders blocked, with Unblock', async () => {
    api.myBlockedRiders.mockResolvedValue(
      ok([
        {
          id: 'b1',
          handle: 'bruno.k',
          displayName: 'Bruno',
          avatarPath: null,
          blockedAt: '2026-12-06T10:00:00Z',
        },
      ]),
    )
    const router = renderAt('/settings/privacy/blocked')
    expect(await screen.findByRole('heading', { level: 1, name: 'Blocked riders' })).toBeVisible()
    expect(await screen.findByText('Blocked 6 December')).toBeVisible()
    expect(screen.getByRole('link', { name: /Bruno/ })).toHaveAttribute('href', '/friends/b1')

    api.myBlockedRiders.mockResolvedValue(ok([]))
    fireEvent.click(button('Unblock Bruno'))
    await waitFor(() => expect(toast()).toHaveTextContent('Bruno is unblocked.'))
    expect(api.unblockRider).toHaveBeenCalledWith('b1')
    expect(await screen.findByText("You haven't blocked anyone.")).toBeVisible()
    expect(router.state.location.pathname).toBe('/settings/privacy/blocked')
  })
})
