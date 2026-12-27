import { describe, expect, it } from 'vitest'
import { categorySlug } from './categories'

describe('categorySlug', () => {
  it('makes an address from the English name', () => {
    expect(categorySlug('Tyres & more', [])).toBe('tyres-more')
    expect(categorySlug('Ķiveres', [])).toBe('kiveres')
  })

  it('numbers one that is taken, and names one with no plain letters', () => {
    expect(categorySlug('Shop', ['shop', 'shop-2'])).toBe('shop-3')
    expect(categorySlug('Шины', [])).toBe('category')
  })
})
