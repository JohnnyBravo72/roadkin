import { describe, expect, it } from 'vitest'
import { supportMail } from './support'

describe('supportMail', () => {
  it('fills in the subject and the text, with line breaks and Cyrillic kept', () => {
    const url = new URL(supportMail('help@example.com', 'RoadKin: проблема', '\n\nVersion: 1 & 2'))
    expect(url.pathname).toBe('help@example.com')
    expect(url.searchParams.get('subject')).toBe('RoadKin: проблема')
    expect(url.searchParams.get('body')).toBe('\n\nVersion: 1 & 2')
  })
})
