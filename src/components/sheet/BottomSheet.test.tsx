import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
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
    const backdrop = container.querySelector('.sheet-backdrop')!
    fireEvent.pointerDown(backdrop)
    fireEvent.click(backdrop)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('stays open when a press that began elsewhere ends on the backdrop', () => {
    // E.g. the finger that opened SOS by holding the pill lifts over the backdrop.
    const { onClose, container } = renderSheet(true)
    fireEvent.click(container.querySelector('.sheet-backdrop')!)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('focuses the content’s data-autofocus control, and new content when it is swapped in', () => {
    const ui = (content: ReactNode, key: string) => (
      <BottomSheet open label="Test sheet" contentKey={key} onClose={vi.fn()}>
        {content}
      </BottomSheet>
    )
    const { rerender } = render(ui(<button data-autofocus>Confirm</button>, 'a'))
    expect(screen.getByRole('button', { name: 'Confirm' })).toHaveFocus()

    rerender(ui(<p>Next step</p>, 'b'))
    expect(dialog()).toHaveFocus()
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
