import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { readQr } from '../../lib/camera/qrDecoder'
import { riderLink } from './riderLink'
import { RiderQr } from './RiderQr'

const LINK = riderLink('K7QM4XPAH4RV9NQT', 'https://johnnybravo72.github.io/roadkin/')

/** The drawing as a picture, `scale` pixels to a module, dark on light. */
function picture(svg: Element, scale: number): ImageData {
  const size = Number(svg.getAttribute('viewBox')!.split(' ')[2])
  const side = size * scale
  const data = new Uint8ClampedArray(side * side * 4).fill(255)
  const path = svg.querySelector('path')!.getAttribute('d')!
  for (const [, x, y, length] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) {
    for (let row = Number(y) * scale; row < (Number(y) + 1) * scale; row += 1) {
      const start = row * side + Number(x) * scale
      for (let pixel = start; pixel < start + Number(length) * scale; pixel += 1) {
        data.fill(0, pixel * 4, pixel * 4 + 3)
      }
    }
  }
  return { width: side, height: side, data, colorSpace: 'srgb' } as ImageData
}

describe('the QR', () => {
  it("is a labelled picture that the app's own scanner reads as the rider's link", () => {
    render(<RiderQr text={LINK} label="Your QR code" />)
    const svg = screen.getByRole('img', { name: 'Your QR code' })
    expect(readQr(picture(svg, 5))).toBe(LINK)
  })

  it('keeps the empty edge a scanner needs: 4 modules all round', () => {
    const { container } = render(<RiderQr text={LINK} label="Your QR code" />)
    const svg = container.querySelector('svg')!
    const size = Number(svg.getAttribute('viewBox')!.split(' ')[2])
    const runs = [
      ...svg
        .querySelector('path')!
        .getAttribute('d')!
        .matchAll(/M(\d+) (\d+)h(\d+)/g),
    ]
    const lefts = runs.map((run) => Number(run[1]))
    const rights = runs.map((run) => Number(run[1]) + Number(run[3]))
    const rows = runs.map((run) => Number(run[2]))
    expect([Math.min(...lefts), Math.min(...rows)]).toEqual([4, 4])
    expect([size - Math.max(...rights), size - 1 - Math.max(...rows)]).toEqual([4, 4])
  })
})

describe('reading a picture', () => {
  it('finds nothing where there is no QR', () => {
    const data = new Uint8ClampedArray(200 * 200 * 4).fill(200)
    expect(readQr({ width: 200, height: 200, data, colorSpace: 'srgb' } as ImageData)).toBeNull()
  })
})
