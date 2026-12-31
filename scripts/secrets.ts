/**
 * Detects secrets that must never be committed or shipped (CLAUDE.md guardrail):
 * Supabase secret keys, service-role tokens and private keys, such as Firebase's. The publishable (anon) key is allowed.
 */

/** New-style Supabase secret key: sb_secret_… */
const SECRET_KEY = /sb_secret_[A-Za-z0-9_-]{10,}/

/** A private key with its content, also inside JSON, where a new line is written \n. */
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----(?:\s|\\n)*[A-Za-z0-9+/]{20,}/

/** Any JSON Web Token: header.payload.signature, each base64url. */
const JWT = /eyJ[A-Za-z0-9_-]{5,}\.eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g

function jwtRole(token: string): unknown {
  try {
    const payload = token.split('.')[1]
    const json = Buffer.from(payload, 'base64url').toString('utf8')
    return (JSON.parse(json) as { role?: unknown }).role
  } catch {
    return undefined
  }
}

/** Reasons the text contains a forbidden secret (empty when clean). */
export function findSecrets(text: string): string[] {
  const reasons: string[] = []
  if (SECRET_KEY.test(text)) reasons.push('Supabase secret key (sb_secret_…)')
  if (PRIVATE_KEY.test(text)) reasons.push('Private key')
  for (const match of text.matchAll(JWT)) {
    if (jwtRole(match[0]) === 'service_role') reasons.push('Supabase service_role key (JWT)')
  }
  return reasons
}

/** .env, .env.local, .env.production … must never be committed; .env.example may. */
export function isForbiddenEnvFile(path: string): boolean {
  const name = path.split('/').pop() ?? path
  return /^\.env(\..+)?$/.test(name) && name !== '.env.example'
}
