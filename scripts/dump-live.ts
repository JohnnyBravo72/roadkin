/**
 * Saves every row of our own tables on the hosted project, before a migration runs there:
 *
 *   npm run dump:live
 *
 * One JSON file per table in backups/{time}/, which Git ignores: the rows are riders' personal
 * data and never leave this computer. Copies older than 14 days are deleted first, never the newest.
 *
 * `supabase db dump` needs Docker, which this project's computer doesn't have, so this reads
 * through `supabase db query --read-only`. It covers the schemas public and private and the
 * migration history. Not in it: the schema itself (supabase/migrations is its source),
 * Supabase's own tables (auth, storage, cron) and Storage files. Our migrations don't touch them.
 */
import { execFileSync, execSync } from 'node:child_process'
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { oldDumps } from './old-dumps.ts'
import { findSecrets } from './secrets.ts'

const folder = join('backups', new Date().toISOString().slice(0, 19).replaceAll(':', '-'))

// Refuse to write anywhere Git could pick it up.
execFileSync('git', ['check-ignore', '--quiet', join(folder, 'probe.json')])
mkdirSync('backups', { recursive: true })
for (const name of oldDumps(readdirSync('backups'), Date.now())) {
  rmSync(join('backups', name), { recursive: true })
  console.log(`Deleted the copy of ${name}: older than 14 days`)
}
mkdirSync(folder, { recursive: true })

/** One read-only statement; the answer's rows. */
function query<Row>(sql: string): Row[] {
  const file = join(folder, 'query.sql')
  writeFileSync(file, sql)
  try {
    // Through the shell: on Windows npx is a .cmd file. Nothing in the command comes from outside.
    const answer = execSync(
      `npx supabase db query --remote --read-only --output-format json --file "${file}"`,
      { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] },
    )
    return (JSON.parse(answer.slice(answer.indexOf('{'))) as { rows: Row[] }).rows
  } finally {
    rmSync(file, { force: true })
  }
}

const tables = query<{ name: string }>(
  `select format('%I.%I', schemaname, tablename) as name
   from pg_catalog.pg_tables
   where schemaname in ('public', 'private')
      or (schemaname = 'supabase_migrations' and tablename = 'schema_migrations')
   order by 1`,
).map((row) => row.name)

let total = 0
for (const table of tables) {
  const [row] = query<{ total: number; data: unknown[] }>(
    `select count(*)::int as total, coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) as data from ${table} t`,
  )
  if (!row || row.data.length !== row.total) throw new Error(`${table}: rows are missing`)
  const text = JSON.stringify(row.data, null, 1)
  // Our secrets are never in a table. If one ever is, it isn't copied, and this says where.
  const [secret] = findSecrets(text)
  if (secret) throw new Error(`${table} holds a secret and wasn't saved: ${secret}`)
  writeFileSync(join(folder, `${table}.json`), text)
  total += row.total
  console.log(`${table}: ${row.total}`)
}
console.log(`${tables.length} tables, ${total} rows in ${folder}`)
