import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { SwitchRow } from '../../components/screen/SwitchRow'
import { recordForEveryone, setRecordForEveryone } from '../../lib/api/staff'
import { useOnline } from '../../pwa/useOnline'

/**
 * Record for every signed-in rider, or (off) only for admins (D93): off until the drives on Android
 * and the iPhone have passed. The database refuses anyone else and writes each change to the audit
 * log.
 */
export function RecordSwitch() {
  const { t } = useTranslation()
  const online = useOnline()
  const [on, setOn] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    void recordForEveryone().then((result) => {
      if (!current) return
      setBusy(false)
      setFailed(!result.ok)
      if (result.ok) setOn(result.value)
    })
    return () => {
      current = false
    }
  }, [])

  async function change(next: boolean) {
    setBusy(true)
    const result = await setRecordForEveryone(next)
    setBusy(false)
    setFailed(!result.ok)
    if (result.ok) setOn(result.value)
  }

  return (
    <section className="admin-section" aria-labelledby="admin-record">
      <h2 className="h-m" id="admin-record">
        {t('admin.record.title')}
      </h2>
      {on === null && busy ? (
        <p className="screen-note" aria-busy="true">
          {t('admin.loading')}
        </p>
      ) : null}
      {on !== null ? (
        <div className="card card--flush">
          <SwitchRow
            label={t('admin.record.label')}
            hint={t(on ? 'admin.record.on' : 'admin.record.off')}
            checked={on}
            disabled={busy || !online}
            onChange={(next) => void change(next)}
          />
        </div>
      ) : null}
      {failed ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('admin.failed')}
        </p>
      ) : null}
      {failed && on === null ? (
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || !online}
          onClick={() => {
            setBusy(true)
            void recordForEveryone().then((result) => {
              setBusy(false)
              setFailed(!result.ok)
              if (result.ok) setOn(result.value)
            })
          }}
        >
          {t('admin.retry')}
        </button>
      ) : null}
    </section>
  )
}
