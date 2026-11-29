import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Icon } from './Icon'
import { ICON_NAMES } from './iconNames'
import sprite from './icons.svg?raw'

const spriteIds = [...sprite.matchAll(/<symbol id="i-([a-z0-9-]+)"/g)].map((m) => m[1])

describe('icon sprite', () => {
  it('has exactly the symbols listed in ICON_NAMES', () => {
    expect(spriteIds).toEqual([...ICON_NAMES])
  })

  it('keeps the biker icons from the prototype', () => {
    for (const name of ['helmet', 'moto', 'flag', 'gauge', 'view', 'wrench', 'sos'] as const) {
      expect(spriteIds).toContain(name)
    }
  })
})

describe('Icon', () => {
  it('references its symbol and is hidden from assistive technology', () => {
    const { container } = render(<Icon name="moto" className="extra" />)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveClass('i', 'extra')
    expect(svg.querySelector('use')).toHaveAttribute('href', '#i-moto')
  })
})
