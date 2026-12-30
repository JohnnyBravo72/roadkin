import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { loadOtherLanguages } from '../i18n'
import { useTextsIn } from '../i18n/useTextsIn'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { contactLink } from '../features/contacts/contactLink'
import { keepContacts } from '../features/contacts/keptContacts'
import { showPhone, toPhone } from '../features/contacts/phone'
import { smsLink, smsPhone } from '../features/contacts/sms'
import { KinMessage } from '../features/kin/KinMessage'
import { nextAnswer, type Answered } from '../features/live/answered'
import { useInboxVersion } from '../features/live/liveContext'
import { useMyProfile } from '../features/profile/useMyProfile'
import {
  addContact,
  contactNoticeOpened,
  myContacts,
  removeContact,
  type ContactLanguage,
  type EmergencyContact,
} from '../lib/api/contacts'
import type { KinErrorKey } from '../lib/api/kin'
import { appRoot } from '../lib/appRoot'
import { useOnline } from '../pwa/useOnline'
import './ProfileScreen.css'
import '../components/sos/Sos.css'

const MAX_CONTACTS = 5
const LANGUAGES: readonly { code: ContactLanguage; name: string }[] = [
  { code: 'lv', name: 'Latviešu' },
  { code: 'ru', name: 'Русский' },
  { code: 'en', name: 'English' },
]

type ContactsState =
  | { status: 'loading' }
  | { status: 'ready'; contacts: EmergencyContact[] }
  | { status: 'error'; error: KinErrorKey }

/**
 * Settings › SOS and emergency › Emergency contacts (RK-089, D76): up to five, each told by a text
 * from the rider's own phone, with a link to say no. Who said no stays listed, without the number,
 * until the rider removes the note.
 */
export function ContactsScreen() {
  // The text to a new contact is in their language: there by the time they are added.
  useEffect(loadOtherLanguages, [])
  const { t } = useTranslation()
  const { status, user } = useAuth()

  return (
    <SubScreen
      title={t('contacts.title')}
      eyebrow={t('settings.sos.title')}
      intro={t('contacts.intro')}
      fallback={paths.sos}
    >
      {status === 'signedIn' && user ? (
        <Contacts riderId={user.id} />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('contacts.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}

function Contacts({ riderId }: { riderId: string }) {
  const { t } = useTranslation()
  const online = useOnline()
  const live = useInboxVersion()
  const profile = useMyProfile(riderId).state
  const riderName =
    (profile.status === 'ready' ? profile.profile.displayName : null) ?? t('kin.aRider')
  const [attempt, setAttempt] = useState(0)
  const [adding, setAdding] = useState(false)
  const [answer, setAnswer] = useState<Answered<ContactsState> | null>(null)
  const state: ContactsState = answer?.state ?? { status: 'loading' }
  const reload = useCallback(() => setAttempt((n) => n + 1), [])

  useEffect(() => {
    let current = true
    void myContacts().then((result) => {
      if (!current) return
      if (result.ok) keepContacts(result.value)
      const next: ContactsState = result.ok
        ? { status: 'ready', contacts: result.value }
        : { status: 'error', error: result.error }
      setAnswer((last) => nextAnswer(last, { question: 'contacts', state: next }))
    })
    return () => {
      current = false
    }
  }, [attempt, live])

  if (state.status === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('contacts.loading')}
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <>
        <KinMessage error={state.error} />
        <button type="button" className="btn btn-ghost" onClick={reload}>
          {t('kin.retry')}
        </button>
      </>
    )
  }

  const full = state.contacts.filter(({ optedOut }) => !optedOut).length >= MAX_CONTACTS
  return (
    <>
      {state.contacts.length ? (
        <ul className="contact-list">
          {state.contacts.map((contact) => (
            <li key={contact.id} className="card contact-card">
              <ContactCard contact={contact} riderName={riderName} onChanged={reload} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="screen-note">{t('contacts.empty')}</p>
      )}
      {adding ? (
        <AddContact
          onAdded={() => {
            setAdding(false)
            reload()
          }}
          onCancel={() => setAdding(false)}
        />
      ) : full ? (
        <p className="screen-note">{t('contacts.full')}</p>
      ) : (
        <button
          type="button"
          className="btn btn-primary"
          disabled={!online}
          onClick={() => setAdding(true)}
        >
          <Icon name="plus" />
          {t('contacts.add')}
        </button>
      )}
      {!online ? <p className="screen-note">{t('contacts.offline')}</p> : null}
    </>
  )
}

interface ContactCardProps {
  contact: EmergencyContact
  riderName: string
  onChanged: () => void
}

function ContactCard({ contact, riderName, onChanged }: ContactCardProps) {
  const { t } = useTranslation()
  const textsIn = useTextsIn([contact.language])
  const toast = useToast()
  const online = useOnline()
  const [armed, setArmed] = useState(false)
  const { name } = contact

  async function remove() {
    if (!armed) {
      setArmed(true)
      return
    }
    setArmed(false)
    const ok = await removeContact(contact.id)
    toast(t(ok ? 'contacts.removed' : 'contacts.errors.unknown', { name }), {
      icon: ok ? 'check' : 'alert',
    })
    if (ok) onChanged()
  }

  // In the contact's own language, like the page behind the link.
  const notice = textsIn(contact.language)('contacts.notice', {
    name: riderName,
    link: contactLink(contact.token, contact.language, appRoot()),
  })

  return (
    <>
      <div className="contact-card__head">
        <span className="sos-contact__who">
          <b>{name}</b>
          {contact.phone ? <small>{showPhone(contact.phone)}</small> : null}
        </span>
        <button
          type="button"
          className={armed ? 'link-btn contact-card__remove is-armed' : 'link-btn'}
          disabled={!online}
          aria-label={armed ? t('contacts.removeConfirm') : t('contacts.removeLabel', { name })}
          onClick={() => void remove()}
          onBlur={() => setArmed(false)}
        >
          {armed ? t('contacts.removeConfirm') : t('contacts.remove')}
        </button>
      </div>
      {contact.optedOut || !contact.phone ? (
        <p className="contact-card__no">{t('contacts.optedOut')}</p>
      ) : (
        <>
          <p className="screen-note">
            {contact.noticeOpened ? t('contacts.told') : t('contacts.tellWhy', { name })}
          </p>
          <a
            className={contact.noticeOpened ? 'btn btn-ghost' : 'btn btn-primary'}
            href={smsLink([contact.phone], notice, smsPhone())}
            onClick={() => {
              void contactNoticeOpened(contact.id).then((ok) => {
                if (ok) onChanged()
              })
            }}
          >
            <Icon name="chat" />
            {t(contact.noticeOpened ? 'contacts.tellAgain' : 'contacts.tell', { name })}
          </a>
        </>
      )}
    </>
  )
}

type FormError = 'name' | 'phone' | 'already' | 'optedOut' | 'full' | KinErrorKey

function AddContact({ onAdded, onCancel }: { onAdded: () => void; onCancel: () => void }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const id = useId()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [language, setLanguage] = useState<ContactLanguage>(
    i18n.language === 'ru' ? 'ru' : i18n.language === 'en' ? 'en' : 'lv',
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<FormError | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const tidy = name.trim()
    const number = toPhone(phone)
    if (!tidy || tidy.length > 60) return setError('name')
    if (!number) return setError('phone')
    setBusy(true)
    setError(null)
    const result = await addContact(tidy, number, language)
    setBusy(false)
    if (!result.ok) return setError(result.error)
    if (result.value !== 'added') return setError(result.value)
    toast(t('contacts.added', { name: tidy }), { icon: 'check' })
    onAdded()
  }

  return (
    <form className="card contact-form" noValidate onSubmit={(event) => void submit(event)}>
      <div>
        <label className="profile-label" htmlFor={`${id}-name`}>
          {t('contacts.name')}
        </label>
        <div className="field">
          <input
            id={`${id}-name`}
            autoComplete="off"
            maxLength={60}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      </div>
      <div>
        <label className="profile-label" htmlFor={`${id}-phone`}>
          {t('contacts.phone')}
        </label>
        <div className="field">
          <input
            id={`${id}-phone`}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            aria-describedby={`${id}-hint`}
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </div>
        <p className="profile-note" id={`${id}-hint`}>
          {t('contacts.phoneHint')}
        </p>
      </div>
      <fieldset className="medical-blood">
        <legend className="profile-label">{t('contacts.language')}</legend>
        <div className="chips">
          {LANGUAGES.map(({ code, name: label }) => (
            <button
              key={code}
              type="button"
              className="chip hit"
              lang={code}
              aria-pressed={language === code}
              onClick={() => setLanguage(code)}
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`contacts.errors.${error === 'age' || error === 'staff' ? 'unknown' : error}`)}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !online} aria-busy={busy}>
        {t('contacts.save')}
      </button>
      <button type="button" className="btn btn-ghost" onClick={onCancel}>
        {t('contacts.cancel')}
      </button>
    </form>
  )
}
