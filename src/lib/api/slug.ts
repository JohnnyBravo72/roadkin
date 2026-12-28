/**
 * Short address names ("Coast & castles" → "coast-castles") that the database keeps for themes,
 * badges, official challenges and Pitstop's categories. Made once, from the English name, when
 * something is added; admins never see or type them, and nothing changes them afterwards.
 */

/** At most 36 characters, so a number after it stays within the database's 40. */
export function slugFrom(name: string, taken: readonly string[], fallback: string): string {
  const base =
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 36)
      .replace(/^-+|-+$/g, '') || fallback
  let slug = base
  for (let n = 2; taken.includes(slug); n += 1) slug = `${base}-${n}`
  return slug
}

interface Answer {
  error: unknown
}

/**
 * Adds a row under a free short name. When someone else takes the name between reading and adding
 * (unique_violation), it reads again and tries the next one.
 */
export async function insertWithSlug(
  name: string,
  fallback: string,
  read: () => PromiseLike<{ data: { slug: string }[] | null; error: unknown }>,
  insert: (slug: string) => PromiseLike<Answer>,
): Promise<Answer> {
  let answer: Answer = { error: null }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { data, error } = await read()
    if (error) return { error }
    const taken = (data ?? []).map((row) => row.slug)
    answer = await insert(slugFrom(name, taken, fallback))
    if ((answer.error as { code?: string } | null)?.code !== '23505') return answer
  }
  return answer
}
