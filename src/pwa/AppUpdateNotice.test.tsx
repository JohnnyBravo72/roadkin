import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import published from '../../public/android-app.json'
import { AppUpdateNotice } from './AppUpdateNotice'
import { isNewer } from './isNewer'
import { holdUpdatePrompt } from './updateHold'

const webSays = (version: string) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ version })),
  )

afterEach(() => vi.unstubAllGlobals())

it('compares versions by number', () => {
  expect(isNewer('0.10.0', '0.9.49')).toBe(true)
  expect(isNewer('0.9.49', '0.9.49')).toBe(false)
  expect(isNewer('0.9.48', '0.9.49')).toBe(false)
  expect(isNewer('1.0.0', '0.9.49')).toBe(true)
})

it('the version handed out is never one that does not exist yet', () => {
  expect(isNewer(published.version, __APP_VERSION__)).toBe(false)
})

it('says so when a newer app file is out; Later puts it away', async () => {
  webSays('99.0.0')
  render(<AppUpdateNotice />)
  expect(await screen.findByText(/^A new version of the app is out/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Later' }))
  expect(screen.queryByRole('region')).toBeNull()
})

it('waits for the end of a ride', async () => {
  webSays('99.0.0')
  const release = holdUpdatePrompt()
  render(<AppUpdateNotice />)
  await act(async () => {})
  expect(screen.queryByRole('region')).toBeNull()
  act(release)
  expect(await screen.findByRole('region')).toBeVisible()
})

it('stays quiet with the newest version, and without a network', async () => {
  webSays(__APP_VERSION__)
  const { unmount } = render(<AppUpdateNotice />)
  await act(async () => {})
  expect(screen.queryByRole('region')).toBeNull()
  unmount()
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
  render(<AppUpdateNotice />)
  await act(async () => {})
  expect(screen.queryByRole('region')).toBeNull()
})
