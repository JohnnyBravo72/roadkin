import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../../components/toast/toastContext'
import type { StaffRole } from '../../lib/api/staff'
import { hideRoadReport, voteRoadReport, type RoadReport } from '../../lib/api/roadReports'
import { useOnline } from '../../pwa/useOnline'
import { ago } from './ago'

/**
 * A road report a tap found (RK-197): what, how long ago someone last saw it, and Still there or
 * Gone. Who reported it is never known here. Staff may take a false one off the map.
 */
export function ReportFound({
  report,
  role,
  onChanged,
}: {
  report: RoadReport
  role: StaffRole | null
  onChanged: () => void
}) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [busy, setBusy] = useState(false)

  async function run(act: () => Promise<{ ok: boolean; said: string }>) {
    setBusy(true)
    const { ok, said } = await act()
    setBusy(false)
    toast(said, { icon: ok ? 'check' : 'alert' })
    if (ok) onChanged()
  }

  const vote = (stillThere: boolean) =>
    run(async () => {
      const result = await voteRoadReport(report.id, stillThere)
      if (!result.ok) {
        return {
          ok: false,
          said: t(`roadReports.problems.${result.error === 'suspended' ? 'suspended' : 'failed'}`),
        }
      }
      if (result.value === 'tooMany') return { ok: false, said: t('roadReports.problems.tooMany') }
      return {
        ok: true,
        said: t(result.value === 'ended' ? 'roadReports.ended' : 'roadReports.voted'),
      }
    })

  return (
    <div className="map-found__report">
      <b>{t(`roadReports.kinds.${report.what}`)}</b>
      <small>{t('roadReports.lastSeen', { when: ago(report.confirmedAt, i18n.language) })}</small>
      <div className="map-found__votes">
        {([true, false] as const).map((stillThere) => (
          <button
            key={String(stillThere)}
            type="button"
            className="btn btn-ghost btn-sm"
            aria-pressed={report.stillThere === stillThere}
            disabled={busy || !online}
            onClick={() => void vote(stillThere)}
          >
            {t(stillThere ? 'roadReports.stillThere' : 'roadReports.gone')}
          </button>
        ))}
      </div>
      {role ? (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={busy || !online}
          onClick={() =>
            void run(async () => {
              const result = await hideRoadReport(report.id)
              return {
                ok: result.ok,
                said: t(result.ok ? 'roadReports.hidden' : 'roadReports.hideFailed'),
              }
            })
          }
        >
          {t('roadReports.hide')}
        </button>
      ) : null}
    </div>
  )
}
