import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { useToast } from '../../components/toast/toastContext'
import { HAZARDS, reportRoad, type RoadKind } from '../../lib/api/roadReports'
import { useOnline } from '../../pwa/useOnline'

type Problem = 'poorAccuracy' | 'tooMany' | 'denied' | 'noPosition' | 'suspended' | 'failed'

/** One reading of where the phone is, taken now and sent only with the report. */
function here(): Promise<{ lat: number; lng: number; accuracy: number } | 'denied' | 'noPosition'> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve('noPosition')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy }),
      (error) => resolve(error.code === error.PERMISSION_DENIED ? 'denied' : 'noPosition'),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    )
  })
}

/**
 * + Accident or + Observation on the Map tab (M12 task 6, RK-196): what it is, and it is reported
 * where the rider stands. An accident first says to call 112 if someone is hurt: a report on the
 * map brings no help. For when the rider has stopped.
 */
export function ReportSheet({
  kind,
  onReported,
}: {
  kind: 'accident' | 'observation'
  onReported: () => void
}) {
  const { t } = useTranslation()
  const sheet = useSheet()
  const toast = useToast()
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)

  async function send(what: RoadKind) {
    setBusy(true)
    setProblem(null)
    const at = await here()
    const result = typeof at === 'string' ? null : await reportRoad(what, at)
    setBusy(false)
    if (typeof at === 'string') return setProblem(at)
    if (!result?.ok) return setProblem(result?.error === 'suspended' ? 'suspended' : 'failed')
    if (result.value === 'poorAccuracy' || result.value === 'tooMany') {
      return setProblem(result.value)
    }
    toast(t(result.value === 'reported' ? 'roadReports.thanks' : 'roadReports.already'), {
      icon: 'check',
    })
    sheet.close()
    onReported()
  }

  return (
    <div className="wrap report-sheet">
      <h2 className="h-m report-sheet__title">
        {t(kind === 'accident' ? 'roadReports.accidentTitle' : 'roadReports.observationTitle')}
      </h2>
      {kind === 'accident' ? (
        <>
          <p className="screen-text">{t('roadReports.hurt')}</p>
          <a className="btn btn-sos" href="tel:112">
            <Icon name="phone" />
            {t('roadReports.call112')}
          </a>
          <p className="screen-note">{t('roadReports.noHelp')}</p>
        </>
      ) : null}
      <p className="screen-note">{t('roadReports.stopped')}</p>
      {kind === 'accident' ? (
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || !online}
          onClick={() => void send('accident')}
        >
          <Icon name="alert" />
          {t('roadReports.reportHere')}
        </button>
      ) : (
        <div className="report-sheet__kinds">
          {HAZARDS.map((what) => (
            <button
              key={what}
              type="button"
              className="btn btn-ghost"
              disabled={busy || !online}
              onClick={() => void send(what)}
            >
              {t(`roadReports.kinds.${what}`)}
            </button>
          ))}
        </div>
      )}
      <p className="screen-note" role="status">
        {busy ? t('roadReports.sending') : online ? '' : t('roadReports.offline')}
      </p>
      {problem ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`roadReports.problems.${problem}`)}
        </p>
      ) : null}
    </div>
  )
}
