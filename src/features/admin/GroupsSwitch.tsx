import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { SwitchRow } from '../../components/screen/SwitchRow'
import { groupsForEveryone, setGroupsForEveryone } from '../../lib/api/staff'
import { useOnline } from '../../pwa/useOnline'

/**
 * Groups, group chat and direct messages for every signed-in rider who is 16 or older, or (off)
 * only for the tester list (D78). For admins; the database refuses anyone else and writes each
 * change to the audit log.
 */
export function GroupsSwitch() {
  const { t } = useTranslation()
  const online = useOnline()
  const [on, setOn] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    void groupsForEveryone().then((result) => {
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
    const result = await setGroupsForEveryone(next)
    setBusy(false)
    setFailed(!result.ok)
    if (result.ok) setOn(result.value)
  }

  return (
    <section className="admin-section" aria-labelledby="admin-groups">
      <h2 className="h-m" id="admin-groups">
        {t('admin.groups.title')}
      </h2>
      {on === null && busy ? (
        <p className="screen-note" aria-busy="true">
          {t('admin.loading')}
        </p>
      ) : null}
      {on !== null ? (
        <div className="card card--flush">
          <SwitchRow
            label={t('admin.groups.label')}
            hint={t(on ? 'admin.groups.on' : 'admin.groups.off')}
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
            void groupsForEveryone().then((result) => {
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
