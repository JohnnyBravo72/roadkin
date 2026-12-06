import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import StyleCheck from './StyleCheck'

describe('StyleCheck', () => {
  it('renders the display heading scale', () => {
    render(<StyleCheck />)
    expect(screen.getByRole('heading', { level: 1, name: 'Ride out tonight' })).toHaveClass('h-xl')
    expect(screen.getByRole('heading', { level: 2, name: 'Castle quests' })).toHaveClass('h-l')
  })

  it('renders primary and ghost buttons', () => {
    render(<StyleCheck />)
    expect(screen.getByRole('button', { name: 'Post a ride-out' })).toHaveClass('btn-primary')
    expect(screen.getByRole('button', { name: 'Browse rides' })).toHaveClass('btn-ghost')
  })

  it('presses exactly one chip at a time', () => {
    render(<StyleCheck />)
    const chill = screen.getByRole('button', { name: 'Chill' })
    const steady = screen.getByRole('button', { name: 'Steady' })
    expect(steady).toHaveAttribute('aria-pressed', 'true')
    expect(chill).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(chill)

    expect(chill).toHaveAttribute('aria-pressed', 'true')
    expect(steady).toHaveAttribute('aria-pressed', 'false')
  })
})
