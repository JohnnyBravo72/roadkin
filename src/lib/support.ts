/**
 * The team's support address (M13 task 4, RK-132, RK-214). While it is null, Help and support
 * leaves out Contact support and Report a problem (D39: a row that doesn't work isn't shown).
 */
export const SUPPORT_EMAIL: string | null = null

/** An email ready to write: the app's version is in it, nothing about the rider. */
export function supportMail(address: string, subject: string, body: string): string {
  return `mailto:${address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
