import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { describe, expect, it } from 'vitest'
import { useSheet } from './sheetContext'
import { SheetProvider } from './SheetProvider'

/** Sheet content with state of its own, like a report's chosen reason. */
function Counter() {
  const [count, setCount] = useState(0)
  const { close } = useSheet()
  return (
    <>
      <button type="button" onClick={() => setCount((n) => n + 1)}>
        Counted {count}
      </button>
      <button type="button" onClick={close}>
        Done
      </button>
    </>
  )
}

function Screen() {
  const sheet = useSheet()
  return (
    <button type="button" onClick={() => sheet.open(<Counter />, { label: 'Counter' })}>
      Open
    </button>
  )
}

describe('SheetProvider', () => {
  it('gives a sheet opened while the last one slides down content of its own', async () => {
    const router = createMemoryRouter([
      {
        path: '/',
        element: (
          <SheetProvider>
            <Screen />
          </SheetProvider>
        ),
      },
    ])
    render(<RouterProvider router={router} />)

    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Counted 0' }))
    expect(screen.getByRole('button', { name: 'Counted 1' })).toBeInTheDocument()

    // Closed and opened again at once: jsdom runs no slide-down, so the old content is still there.
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    await act(async () => {
      await new Promise((settled) => setTimeout(settled, 50))
    })
    fireEvent.click(screen.getByRole('button', { name: 'Open', hidden: true }))
    expect(await screen.findByRole('button', { name: 'Counted 0' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Counted 1', hidden: true })).toBeNull()
  })
})
