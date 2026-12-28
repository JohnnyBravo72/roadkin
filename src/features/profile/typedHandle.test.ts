import { describe, expect, it } from 'vitest'
import { typedHandle } from './profileFields'

const typed = (value: string, cursor = value.length) => {
  const input = document.createElement('input')
  input.value = value
  input.setSelectionRange(cursor, cursor)
  return input
}

describe('typedHandle', () => {
  it('turns capitals into small letters', () => {
    const input = typed('Janis.B')
    expect(typedHandle(input)).toBe('janis.b')
    expect(input.value).toBe('janis.b')
  })

  it('leaves the cursor where it was, in the middle too', () => {
    const input = typed('jaNis.b', 3)
    typedHandle(input)
    expect(input.selectionStart).toBe(3)
    expect(input.selectionEnd).toBe(3)
  })

  it('leaves small letters alone', () => {
    expect(typedHandle(typed('rider_7'))).toBe('rider_7')
  })
})
