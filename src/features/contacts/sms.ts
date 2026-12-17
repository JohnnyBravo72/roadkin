/**
 * Texts from the rider's own phone (RK-203, D21): a link that opens its SMS app with the numbers and
 * the words filled in. The rider sends it; nothing goes through our servers, and it needs no
 * internet, only a mobile signal.
 *
 * iPhone and Android want several numbers in different forms, and neither form is in the standard
 * (RFC 5724): checked on real phones (docs/TESTING_QUEUE.md).
 */
export type SmsPhone = 'apple' | 'other'

export function smsPhone(userAgent = navigator.userAgent, touchPoints = navigator.maxTouchPoints) {
  const apple =
    /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)
  return apple ? 'apple' : ('other' as SmsPhone)
}

export function smsLink(numbers: readonly string[], body: string, phone: SmsPhone): string {
  const text = encodeURIComponent(body)
  if (phone === 'apple') {
    return numbers.length === 1
      ? `sms:${numbers[0]}&body=${text}`
      : `sms:/open?addresses=${numbers.join(',')}&body=${text}`
  }
  return `sms:${numbers.join(',')}?body=${text}`
}
