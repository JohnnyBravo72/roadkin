import type { Texts } from '../../lib/api/quests'

/** A text in the rider's language, else English (D25: Russian falls back to English). */
export function inLanguage(texts: Texts | null | undefined, language: string): string {
  if (!texts) return ''
  return texts[language as 'en' | 'lv' | 'ru'] ?? texts.en ?? texts.lv ?? ''
}

/** Today as YYYY-MM-DD on the rider's own phone. */
export function todayHere(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** The first checkpoint, in their order, with no check-in yet; none once all have one. */
export function nextCheckpoint<T extends { id: string }>(
  checkpoints: T[],
  states: Record<string, string> | undefined,
): T | null {
  const checked = (id: string) => states?.[id] === 'done' || states?.[id] === 'checking'
  return checkpoints.find((checkpoint) => !checked(checkpoint.id)) ?? null
}
