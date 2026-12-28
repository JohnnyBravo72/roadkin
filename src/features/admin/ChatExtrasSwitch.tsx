import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { SwitchRow } from '../../components/screen/SwitchRow'
import { chatExtrasSwitches, setChatExtras } from '../../lib/api/staff'
import { useOnline } from '../../pwa/useOnline'

/**
 * Location pins and photos in direct messages (D83), on or off in one click. Off stops new ones at
 * once; those already sent stay. For admins; the database refuses anyone else and writes each
 * change to the audit log. Groups get their switch with their warning (M9b task 5).
 */
export function ChatExtrasSwitch() {
  const { t } = useTranslation()
  const online = useOnline()
  const [on, setOn] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(true)
  const [failed, setFailed] = useState(false)

  function load() {
    setBusy(true)
    return chatExtrasSwitches().then((result) => {
      setBusy(false)
      setFailed(!result.ok)
      if (result.ok) setOn(result.value.direct)
    })
  }

  useEffect(() => {
    let current = true
    void chatExtrasSwitches().then((result) => {
      if (!current) return
      setBusy(false)
      setFailed(!result.ok)
      if (result.ok) setOn(result.value.direct)
    })
    return () => {
      current = false
    }
  }, [])

  async function change(next: boolean) {
    setBusy(true)
    const result = await setChatExtras('direct', next)
    setBusy(false)
    setFailed(!result.ok)
    if (result.ok) setOn(result.value)
  }

  return (
    <section className="admin-section" aria-labelledby="admin-extras">
      <h2 className="h-m" id="admin-extras">
        {t('admin.extras.title')}
      </h2>
      {on === null && busy ? (
        <p className="screen-note" aria-busy="true">
          {t('admin.loading')}
        </p>
      ) : null}
      {on !== null ? (
        <div className="card card--flush">
          <SwitchRow
            label={t('admin.extras.direct')}
            hint={t(on ? 'admin.extras.directOn' : 'admin.extras.directOff')}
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
          onClick={() => void load()}
        >
          {t('admin.retry')}
        </button>
      ) : null}
    </section>
  )
}
