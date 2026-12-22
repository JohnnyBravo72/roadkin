import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import { endSos, sosAnswers, type MySos, type SosAnswer } from '../../lib/api/sos'
import { useOnline } from '../../pwa/useOnline'
import { useSosVersion } from '../live/liveContext'

/**
 * The sender's SOS once it is sent (M6 task 6; D77): how many friends it went to and how many
 * phones it really reached, as a number, never who; their answers as they come; and I'm OK, which
 * tells everyone it reached. With no phone reached it says so plainly and points to 112.
 */
export function SosStatus({ sos, onChanged }: { sos: MySos; onChanged: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const live = useSosVersion()
  const [answers, setAnswers] = useState<SosAnswer[]>([])
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let current = true
    void sosAnswers(sos.id).then((result) => {
      if (current && result.ok) setAnswers(result.value)
    })
    return () => {
      current = false
    }
  }, [sos.id, live])

  async function ok() {
    if (!armed) return setArmed(true)
    setBusy(true)
    const result = await endSos()
    setBusy(false)
    setArmed(false)
    if (!result.ok) return toast(t(`kin.errors.${result.error}`), { icon: 'alert' })
    toast(t('sosStatus.toldOk'), { icon: 'check' })
    onChanged()
  }

  if (sos.status !== 'active') {
    return (
      <div className="sos-status" role="status">
        <p className="sos-sheet__text">
          {t(sos.status === 'ok' ? 'sosStatus.endedOk' : 'sosStatus.endedByItself')}
        </p>
      </div>
    )
  }

  return (
    <div className="sos-status">
      <p className="sos-status__count" role="status">
        {sos.friends === 0
          ? t('sosStatus.nobody')
          : `${t('sosStatus.sentTo', { count: sos.friends })} ${t('sosStatus.reached', { count: sos.phones })}`}
      </p>
      {sos.phones === 0 ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('sosStatus.noPhones')}
        </p>
      ) : null}
      {sos.friends === 0 ? (
        <Link to={paths.sosFriends} className="link-btn">
          {t('sosNudge.choose')}
        </Link>
      ) : null}
      {answers.length > 0 ? (
        <ul className="sos-answers" aria-label={t('sosStatus.answers')}>
          {answers.map((answer) => {
            const name = answer.name ?? t('kin.aRider')
            return (
              <li key={answer.riderId}>
                {answer.answer === 'cantHelp'
                  ? t('sosStatus.cantHelp', { name })
                  : answer.etaMin
                    ? t('sosStatus.comingIn', { name, count: answer.etaMin })
                    : t('sosStatus.coming', { name })}
              </li>
            )
          })}
        </ul>
      ) : sos.friends > 0 ? (
        <p className="sos-sheet__text">{t('sosStatus.waiting')}</p>
      ) : null}
      <button
        type="button"
        className={armed ? 'btn btn-ghost is-armed' : 'btn btn-ghost'}
        disabled={busy || !online}
        onClick={() => void ok()}
        onBlur={() => setArmed(false)}
      >
        <Icon name="check" />
        {t(armed ? 'sosStatus.okConfirm' : 'sosStatus.ok')}
      </button>
    </div>
  )
}
