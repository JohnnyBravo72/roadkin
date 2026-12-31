import { describe, expect, it } from 'vitest'
import { findSecrets, isForbiddenEnvFile } from './secrets.ts'

// Fake keys are built at runtime so this file itself never contains one.
const jwt = (payload: object) =>
  [
    Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'),
    Buffer.from(JSON.stringify(payload)).toString('base64url'),
    'c2lnbmF0dXJlLXNpZ25hdHVyZQ',
  ].join('.')

describe('findSecrets', () => {
  it('flags a Supabase secret key', () => {
    const key = 'sb_' + 'secret_' + 'A1b2C3d4E5f6G7h8'
    expect(findSecrets(`const key = "${key}"`)).toEqual(['Supabase secret key (sb_secret_…)'])
  })

  it('flags a service_role token', () => {
    const token = jwt({ iss: 'supabase', role: 'service_role' })
    expect(findSecrets(`SERVICE=${token}`)).toEqual(['Supabase service_role key (JWT)'])
  })

  it('flags a private key, as a file or inside JSON', () => {
    const pem = `-----BEGIN ${'PRIVATE'} KEY-----\n${'MIIEvQ'.repeat(10)}\n`
    expect(findSecrets(pem)).toEqual(['Private key'])
    expect(findSecrets(JSON.stringify([{ text: pem }]))).toEqual(['Private key'])
  })

  it('allows the publishable (anon) key and the project URL', () => {
    const anon = jwt({ iss: 'supabase', role: 'anon' })
    const publishable = 'sb_' + 'publishable_' + 'A1b2C3d4E5f6G7h8'
    expect(findSecrets(`${anon} ${publishable} https://abc.supabase.co`)).toEqual([])
  })

  it('ignores prose about the service-role key', () => {
    expect(findSecrets('The service-role key is used only in Edge Functions.')).toEqual([])
  })
})

describe('isForbiddenEnvFile', () => {
  it('forbids committed environment files but allows the example', () => {
    expect(isForbiddenEnvFile('.env')).toBe(true)
    expect(isForbiddenEnvFile('.env.local')).toBe(true)
    expect(isForbiddenEnvFile('supabase/.env.production')).toBe(true)
    expect(isForbiddenEnvFile('.env.example')).toBe(false)
    expect(isForbiddenEnvFile('src/envelope.ts')).toBe(false)
  })
})
