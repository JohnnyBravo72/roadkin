import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { SubScreen } from '../components/screen/SubScreen'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import {
  BLOOD_TYPES,
  forgetMedicalInfo,
  MAX_NOTES,
  medicalInfo,
  saveMedicalInfo,
} from '../features/sos/medical'
import '../features/rideOut/RideOut.css'
import './ProfileScreen.css'

/**
 * Settings › SOS and emergency › Medical information (RK-211, D35): kept only on this phone and
 * shown in the SOS sheet. Works offline: there is nothing to send.
 */
export function MedicalInfoScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()

  return (
    <SubScreen
      title={t('settings.sos.medical.title')}
      eyebrow={t('settings.sos.title')}
      intro={t('settings.sos.medical.intro')}
      fallback={paths.sos}
    >
      {status === 'signedIn' ? (
        <MedicalForm />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('settings.sos.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}

function MedicalForm() {
  const { t } = useTranslation()
  const toast = useToast()
  const id = useId()
  const [info, setInfo] = useState(medicalInfo)
  const [kept, setKept] = useState(() => info.bloodType !== null || info.notes !== '')

  function save() {
    const ok = saveMedicalInfo(info)
    if (ok) setKept(info.bloodType !== null || info.notes.trim() !== '')
    toast(t(ok ? 'settings.sos.medical.saved' : 'settings.sos.medical.failed'), {
      icon: ok ? 'check' : 'alert',
    })
  }

  return (
    <>
      <fieldset className="medical-blood">
        <legend className="profile-label">{t('settings.sos.medical.bloodType')}</legend>
        <div className="chips">
          {BLOOD_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              className="chip hit"
              aria-pressed={info.bloodType === type}
              // Tapped again, it is not known after all.
              onClick={() => setInfo({ ...info, bloodType: info.bloodType === type ? null : type })}
            >
              {type}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="profile-field">
        <label className="profile-label" htmlFor={id}>
          {t('settings.sos.medical.notes')}
        </label>
        <textarea
          id={id}
          className="ride-note"
          maxLength={MAX_NOTES}
          autoComplete="off"
          placeholder={t('settings.sos.medical.notesHint')}
          value={info.notes}
          onChange={(event) => setInfo({ ...info, notes: event.target.value })}
        />
      </div>
      <button type="button" className="btn btn-primary" onClick={save}>
        {t('settings.sos.medical.save')}
      </button>
      {kept ? (
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            forgetMedicalInfo()
            setInfo({ bloodType: null, notes: '' })
            setKept(false)
            toast(t('settings.sos.medical.removed'), { icon: 'check' })
          }}
        >
          {t('settings.sos.medical.remove')}
        </button>
      ) : null}
      <section className="card text-card">
        <b>{t('settings.sos.medical.idTitle')}</b>
        <p>{t('settings.sos.medical.idText')}</p>
        <p>{t('settings.sos.medical.idIphone')}</p>
        <p>{t('settings.sos.medical.idAndroid')}</p>
      </section>
    </>
  )
}
