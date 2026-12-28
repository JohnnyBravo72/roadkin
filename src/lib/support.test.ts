import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SUPPORT_EMAIL, supportMail } from './support'

describe('supportMail', () => {
  it('writes to the support address, with the subject and nothing else', () => {
    expect(supportMail('RoadKin: question')).toBe(
      `mailto:${SUPPORT_EMAIL}?subject=RoadKin%3A%20question`,
    )
  })

  it('puts line breaks the way mail apps expect them', () => {
    expect(supportMail('A', 'one\ntwo')).toMatch(/&body=one%0D%0Atwo$/)
  })
})

describe('the legal drafts', () => {
  it.each(['PRIVACY_POLICY', 'TERMS_OF_USE'])('%s names the same address, and no other', (name) => {
    const found = readFileSync(`docs/legal/${name}.md`, 'utf8').match(/[\w.+-]+@[\w-]+\.[\w.-]*\w/g)
    expect(new Set(found)).toEqual(new Set([SUPPORT_EMAIL]))
  })
})
