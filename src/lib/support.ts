/**
 * The team's support address (M13 task 4, RK-132, RK-214): the only place the app has it. It will
 * change once RoadKin has its own domain. The legal drafts (docs/legal/) name it too, and
 * support.test.ts fails until they say the same.
 */
export const SUPPORT_EMAIL = 'approadkin@gmail.com'

/**
 * Opens the phone's own mail app with the email ready to write: the rider reads all of it there,
 * and nothing is sent until they send it.
 */
export function supportMail(subject: string, body = ''): string {
  const query = [`subject=${encodeURIComponent(subject)}`]
  // Mail apps expect CRLF line ends in a link (RFC 6068).
  if (body) query.push(`body=${encodeURIComponent(body.replace(/\r?\n/g, '\r\n'))}`)
  return `mailto:${SUPPORT_EMAIL}?${query.join('&')}`
}
