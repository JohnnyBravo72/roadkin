import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, it } from 'vitest'
import { ToastProvider } from '../components/toast/ToastProvider'
import '../i18n'

/** The Android app: its phone, and what the page asked of it. */
const phone = { stops: true, asked: [] as string[] }

beforeEach(() => {
  localStorage.clear()
  Object.assign(phone, { stops: true, asked: [] })
  Object.assign(window, {
    Capacitor: {
      isNativePlatform: () => true,
      nativePromise: async (_plugin: string, method: string) => {
        if (method !== 'read') phone.asked.push(method)
        if (method === 'saver') return { stops: phone.stops }
        return { running: true, text: '', next: 0 }
      },
    },
  })
})

async function open() {
  const { RecordingTestScreen } = await import('./RecordingTestScreen')
  render(
    <MemoryRouter>
      <ToastProvider>
        <RecordingTestScreen />
      </ToastProvider>
    </MemoryRouter>,
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Start recording' }))
}

it('battery saver that stops GPS is told before the recording, and the rider can start anyway', async () => {
  await open()
  expect(await screen.findByRole('alert')).toHaveTextContent(
    "Battery saver is on. With the screen off, this ride won't be recorded.",
  )
  expect(phone.asked).toEqual(['saver'])
  fireEvent.click(screen.getByRole('button', { name: 'Start anyway' }))
  expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeVisible()
  expect(phone.asked).toEqual(['saver', 'start'])
})

it.each([
  ['the page is shown again', () => document.dispatchEvent(new Event('visibilitychange'))],
  ['the app says it is in front', () => window.dispatchEvent(new Event('appInFront'))],
])('Turn it off opens the phone settings; %s: the warning is gone', async (_, back) => {
  await open()
  fireEvent.click(await screen.findByRole('button', { name: 'Turn it off' }))
  expect(phone.asked).toEqual(['saver', 'openSaver'])
  phone.stops = false
  act(() => void back())
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  fireEvent.click(screen.getByRole('button', { name: 'Start recording' }))
  expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeVisible()
})

it('nothing in the way: it starts at once', async () => {
  phone.stops = false
  await open()
  expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeVisible()
  expect(phone.asked).toEqual(['saver', 'start'])
})
