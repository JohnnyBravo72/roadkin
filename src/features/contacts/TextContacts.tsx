import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTextsIn } from '../../i18n/useTextsIn'
import { Icon } from '../../components/icons/Icon'
import { plusCode } from '../../lib/geo/plusCode'
import type { SosPosition } from '../sos/useSosPosition'
import { keptContacts, type KeptContact } from './keptContacts'
import { showPhone } from './phone'
import { smsLink, smsPhone } from './sms'

interface TextContactsProps {
  what: 'accident' | 'breakdown' | 'outOfFuel' | 'other'
  position: SosPosition | null
}

/**
 * The rider's emergency contacts in the SOS sheet (RK-203, RK-089): text all of them, or call or
 * text one. From the rider's own phone and from the copy kept on it, so it works without internet.
 */
export function TextContacts({ what, position }: TextContactsProps) {
  const { t, i18n } = useTranslation()
  const [contacts] = useState(keptContacts)
  const textsIn = useTextsIn(contacts.map(({ language }) => language))
  if (!contacts.length) return null

  /** In the contact's language; to several who read different ones, in the rider's. */
  function body(to: readonly KeptContact[]): string {
    const same = to.every(({ language }) => language === to[0].language)
    const say = textsIn(same ? to[0].language : i18n.language)
    const help = say(`contacts.sos.${what}`)
    if (!position) return help
    const point = `${position.lat.toFixed(5)},${position.lng.toFixed(5)}`
    const where = say('contacts.sos.position', {
      meters: Math.max(1, Math.round(position.accuracyM)),
      link: `https://www.google.com/maps?q=${point}`,
      code: plusCode(position.lat, position.lng),
    })
    return `${help} ${where}`
  }
  const text = (to: readonly KeptContact[]) =>
    smsLink(
      to.map(({ phone }) => phone),
      body(to),
      smsPhone(),
    )

  return (
    <section className="card sos-where" aria-labelledby="sos-contacts">
      <h3 className="eyebrow" id="sos-contacts">
        {t('contacts.sos.title')}
      </h3>
      {contacts.length > 1 ? (
        <a className="btn btn-ghost" href={text(contacts)}>
          <Icon name="chat" />
          {t('contacts.sos.all')}
        </a>
      ) : null}
      <ul className="sos-contacts">
        {contacts.map((contact) => (
          <li key={contact.phone} className="sos-contact">
            <span className="sos-contact__who">
              <b>{contact.name}</b>
              <small>{showPhone(contact.phone)}</small>
            </span>
            <a
              className="iconbtn"
              href={text([contact])}
              aria-label={t('contacts.sos.text', { name: contact.name })}
            >
              <Icon name="chat" />
            </a>
            <a
              className="iconbtn"
              href={`tel:${contact.phone}`}
              aria-label={t('contacts.sos.call', { name: contact.name })}
            >
              <Icon name="phone" />
            </a>
          </li>
        ))}
      </ul>
      <p className="sos-where__accuracy">{t('contacts.sos.allHint')}</p>
    </section>
  )
}
