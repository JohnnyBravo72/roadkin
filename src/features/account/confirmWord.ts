/**
 * Whether the rider typed the confirmation word (DELETE, DZĒST): capitals, accents and spaces
 * around it don't matter, so "dzest" on a phone keyboard counts.
 */
export function isConfirmWord(typed: string, word: string): boolean {
  const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').trim().toUpperCase()
  return plain(word) !== '' && plain(typed) === plain(word)
}
