/**
 * Puts the Firebase key into Supabase's secrets, without showing it (docs/NATIVE_APP_PLAN.md, N6):
 *
 *   npm run firebase-key
 *
 * It reads the key file in backups/firebase/, which Git ignores, stores only what `notify` needs, and
 * compares fingerprints. The file itself is yours to delete afterwards.
 */
import { execFileSync, execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const NAME = 'FIREBASE_SERVICE_ACCOUNT'
const folder = join('backups', 'firebase')
const files = readdirSync(folder).filter((name) => name.includes('firebase-adminsdk'))
if (files.length !== 1) throw new Error(`${files.length} key files in ${folder}: there must be one`)
const { project_id, client_email, private_key } = JSON.parse(
  readFileSync(join(folder, files[0]), 'utf8'),
) as Record<string, string | undefined>
if (!project_id || !client_email || !private_key)
  throw new Error("The file isn't a service account's key")
const value = JSON.stringify({ project_id, client_email, private_key })

/** Its output and its errors stay here: they could repeat what it was given. */
function quietly(command: string): string {
  try {
    return execSync(command, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch {
    throw new Error('Supabase did not take the key. Is the project linked?')
  }
}

const env = join(folder, 'secret.env')
execFileSync('git', ['check-ignore', '--quiet', env])
try {
  writeFileSync(env, `${NAME}='${value}'\n`)
  quietly(`npx supabase secrets set --remote --yes --env-file "${env}"`)
} finally {
  rmSync(env, { force: true })
}
const stored = quietly('npx supabase secrets list --remote --output-format json')
if (!stored.includes(createHash('sha256').update(value).digest('hex')))
  throw new Error('Supabase holds something else: run it again')
console.log(`${NAME} is stored for ${project_id}, the same as the file.`)
