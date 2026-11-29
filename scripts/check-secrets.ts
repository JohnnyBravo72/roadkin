/**
 * Fails (exit 1) if a secret is committed or would be deployed (npm run check:secrets; CI).
 * Scans every tracked file and, if present, the built site in dist/.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { findSecrets, isForbiddenEnvFile } from './secrets.ts'

const BINARY = /\.(png|jpe?g|gif|webp|ico|woff2?|mp4|pdf|xlsx)$/i

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name).replaceAll('\\', '/')
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean)
const built = existsSync('dist') ? walk('dist') : []

const problems: string[] = []
for (const file of tracked) {
  if (isForbiddenEnvFile(file)) problems.push(`${file}: environment files must not be committed`)
}
for (const file of [...tracked, ...built]) {
  if (BINARY.test(file) || !existsSync(file)) continue
  for (const reason of findSecrets(readFileSync(file, 'utf8'))) problems.push(`${file}: ${reason}`)
}

if (problems.length > 0) {
  console.error(`Secrets found:\n${problems.map((p) => `  - ${p}`).join('\n')}`)
  process.exit(1)
}
console.log(`No secrets in ${tracked.length} tracked files and ${built.length} built files.`)
