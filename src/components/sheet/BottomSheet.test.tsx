import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BottomSheet } from './BottomSheet'

function renderSheet(open: boolean, onClose = vi.fn()) {
  const utils = render(
    <>
      <button>Opener</button>
      <BottomSheet open={open} label="Test sheet" onClose={onClose}>
        <p>Sheet content</p>
      </BottomSheet>
    </>,
  )
  return { ...utils, onClose }
}

const dialog = () => screen.getByRole('dialog', { name: 'Test sheet', hidden: true })

describe('BottomSheet', () => {
  it('is a labelled modal dialog that takes focus when open', () => {
    renderSheet(true)
    expect(dialog()).toHaveAttribute('aria-modal', 'true')
    expect(dialog()).toHaveClass('is-open')
    expect(dialog()).not.toHaveAttribute('inert')
    expect(dialog()).toHaveFocus()
    expect(screen.getByText('Sheet content')).toBeInTheDocument()
  })

  it('is inert and off screen when closed', () => {
    renderSheet(false)
    expect(dialog()).toHaveAttribute('inert')
    expect(dialog()).not.toHaveClass('is-open')
  })

  it('closes with the close button', () => {
    const { onClose } = renderSheet(true)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes with Escape, but only while open', () => {
    const { onClose, rerender } = renderSheet(true)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)

    rerender(
      <BottomSheet open={false} label="Test sheet" onClose={onClose}>
        <p>Sheet content</p>
      </BottomSheet>,
    )
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes when the backdrop is tapped', () => {
    const { onClose, container } = renderSheet(true)
    fireEvent.click(container.querySelector('.sheet-backdrop')!)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('gives focus back to the opener when it closes', () => {
    const onClose = vi.fn()
    const ui = (open: boolean) => (
      <>
        <button>Opener</button>
        <BottomSheet open={open} label="Test sheet" onClose={onClose}>
          <p>Sheet content</p>
        </BottomSheet>
      </>
    )
    const { rerender } = render(ui(false))
    screen.getByRole('button', { name: 'Opener' }).focus()

    rerender(ui(true))
    expect(dialog()).toHaveFocus()

    rerender(ui(false))
    expect(screen.getByRole('button', { name: 'Opener' })).toHaveFocus()
  })
})
