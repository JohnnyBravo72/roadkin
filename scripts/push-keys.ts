/**
 * Makes RoadKin's push key pair and the secret the database shares with the notify function:
 *
 *   npm run push-keys
 *
 * Writes them to backups/push-keys.txt, which Git ignores, and prints none of them. Once only: with
 * a new key pair every phone has to turn notifications on again. docs/ARCHITECTURE.md §3 says where
 * each value goes; delete the file afterwards.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'

const file = 'backups/push-keys.txt'
execFileSync('git', ['check-ignore', '--quiet', file])
if (existsSync(file)) {
  console.error(`${file} is already there. Use those keys, or delete the file first.`)
  process.exit(1)
}

const base64url = (bytes: ArrayBuffer | Uint8Array) =>
  Buffer.from(bytes as Uint8Array).toString('base64url')
const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
  'deriveBits',
])
const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey)

mkdirSync('backups', { recursive: true })
writeFileSync(
  file,
  [
    `VAPID_PUBLIC_KEY=${base64url(await crypto.subtle.exportKey('raw', pair.publicKey))}`,
    `VAPID_PRIVATE_KEY=${d}`,
    `NOTIFY_SECRET=${base64url(crypto.getRandomValues(new Uint8Array(32)))}`,
    '',
  ].join('\n'),
)
console.log(`Written to ${file}. Don't share it or paste it in a chat.`)
