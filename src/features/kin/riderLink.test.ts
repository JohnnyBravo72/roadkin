import { describe, expect, it } from 'vitest'
import { foundWithFrom, riderLink, riderTokenFromHash, riderTokenFromScan } from './riderLink'

const ROOT = 'https://johnnybravo72.github.io/roadkin/'
const TOKEN = 'K7QM4XPAH4RV9NQT'

describe("a rider's personal link", () => {
  it('is the root page with the token after #, where it never leaves the browser', () => {
    const link = riderLink(TOKEN, ROOT)
    expect(link).toBe(`${ROOT}#rider=${TOKEN}`)
    expect(new URL(link).pathname + new URL(link).search).toBe('/roadkin/')
  })

  it('is read back from the address, however it was typed', () => {
    expect(riderTokenFromHash(`#rider=${TOKEN}`)).toBe(TOKEN)
    expect(riderTokenFromHash('#rider=k7qm-4xpa-h4rv-9nqt')).toBe(TOKEN)
    // A link that can't work still gets an answer ("isn't available").
    expect(riderTokenFromHash('#rider=short')).toBe('SHORT')
    expect(riderTokenFromHash('#rider=')).toBeNull()
    expect(riderTokenFromHash('#kin=K7QM4XPA')).toBeNull()
    expect(riderTokenFromHash('')).toBeNull()
  })
})

describe('a scanned QR', () => {
  it("is a rider's only when it is this app's own rider link", () => {
    expect(riderTokenFromScan(riderLink(TOKEN, ROOT), ROOT)).toBe(TOKEN)
    expect(riderTokenFromScan(` ${ROOT}#rider=${TOKEN.toLowerCase()}\n`, ROOT)).toBe(TOKEN)
    expect(riderTokenFromScan(`https://johnnybravo72.github.io/roadkin#rider=${TOKEN}`, ROOT)).toBe(
      TOKEN,
    )
  })

  it.each([
    ['plain text', 'hello'],
    ['a bare token', TOKEN],
    ['another site', `https://example.com/roadkin/#rider=${TOKEN}`],
    ['a look-alike site', `https://johnnybravo72.github.io.example.com/roadkin/#rider=${TOKEN}`],
    ['another project of the same site', `https://johnnybravo72.github.io/other/#rider=${TOKEN}`],
    ['another page of the app', `${ROOT}settings/#rider=${TOKEN}`],
    ['not encrypted', `http://johnnybravo72.github.io/roadkin/#rider=${TOKEN}`],
    ['the app without a token', ROOT],
    ['a token that is too short', `${ROOT}#rider=K7QM4XPA`],
    ['a token with letters tokens never have', `${ROOT}#rider=K7QM4XPAH4RV9NQ0`],
    ['an invite', `${ROOT}#kin=K7QM4XPA`],
    ['a script', `javascript:alert(1)//#rider=${TOKEN}`],
    ['a Wi-Fi password', 'WIFI:S:cafe;T:WPA;P:secret;;'],
  ])('is nothing when it holds %s', (_what, text) => {
    expect(riderTokenFromScan(text, ROOT)).toBeNull()
  })
})

describe('how a rider was found', () => {
  it('is read from the history entry', () => {
    expect(foundWithFrom({ foundWith: TOKEN, navDirection: 'none' })).toBe(TOKEN)
    expect(foundWithFrom({ foundWith: 5 })).toBeUndefined()
    expect(foundWithFrom({})).toBeUndefined()
    expect(foundWithFrom(null)).toBeUndefined()
  })
})
