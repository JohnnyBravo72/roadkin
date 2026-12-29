import { fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, Outlet } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { routes } from '../app/router'
import { RecordingContext, type RecordingState } from '../features/recording/recordingContext'
import { BrokenScreen } from './BrokenScreen'

// React and the router report the fault to the console, as they should.
beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}))
afterEach(() => vi.restoreAllMocks())

function show(recording: boolean) {
  let broken = true
  function Screen() {
    if (broken) throw new Error('made up')
    return <h1>Fine again</h1>
  }
  const state = { recording: recording ? {} : null } as RecordingState
  const router = createMemoryRouter([
    {
      element: (
        <RecordingContext value={state}>
          <p>The shell</p>
          <Outlet />
        </RecordingContext>
      ),
      children: [
        { errorElement: <BrokenScreen />, children: [{ path: '/', element: <Screen /> }] },
      ],
    },
  ])
  render(<RouterProvider router={router} />)
  return () => (broken = false)
}

it('keeps the shell, and Try again opens the screen afresh', async () => {
  const mend = show(false)
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
    "This screen didn't open",
  )
  expect(screen.getByText('The shell')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Reload RoadKin' })).toBeInTheDocument()
  mend()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('Fine again')).toBeInTheDocument()
})

it('offers no reload while a ride is recorded: it would interrupt it', async () => {
  show(true)
  expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Reload RoadKin' })).toBeNull()
})

it('covers every address: the shell and each screen in it have an error page', () => {
  const shell = routes.find((route) => route.children)
  expect(shell?.errorElement).toBeDefined()
  expect(shell?.children).toHaveLength(1)
  expect(shell?.children?.[0].errorElement).toBeDefined()
})
