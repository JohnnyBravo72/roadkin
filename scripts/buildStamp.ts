import { execFileSync } from 'node:child_process'

/**
 * The commit Settings › About shows (`__APP_BUILD__`, vite.config.ts): the last one that changed
 * the app riders download, not simply the newest. A push that changes only docs, tests or the
 * database then builds a byte-identical app, so the service worker doesn't change and nobody is
 * offered a "new version" (M3 task 5). Needs the git history: CI checks out with fetch-depth 0.
 */
export const APP_PATHS = [
  'src',
  'public',
  'index.html',
  'package.json',
  'package-lock.json',
  'vite.config.ts',
  'tsconfig.json',
  'tsconfig.app.json',
  // Unit tests live in src but never reach the app.
  ':(exclude,glob)src/**/*.test.ts',
  ':(exclude,glob)src/**/*.test.tsx',
  ':(exclude)src/test',
]

type Git = (args: string[]) => string

const runGit: Git = (args) =>
  execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })

/** The first 7 characters of that commit, or '' without usable history. */
export function buildStamp(git: Git = runGit): string {
  try {
    // A shallow clone's oldest commit looks as if it added every file: it would always win.
    if (git(['rev-parse', '--is-shallow-repository']).trim() === 'true') return ''
    return git(['log', '-1', '--format=%H', '--', ...APP_PATHS])
      .trim()
      .slice(0, 7)
  } catch {
    return ''
  }
}
