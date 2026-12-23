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
