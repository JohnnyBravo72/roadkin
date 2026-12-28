import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { AUDIT_PAGE, auditLog, type AuditEntry } from '../../lib/api/staff'
import { useOnline } from '../../pwa/useOnline'

/** What staff changed, newest first (RK-190). For admins; the database gives others nothing. */
export function AuditLog({ ownId }: { ownId: string }) {
  const { t, i18n } = useTranslation()
  const online = useOnline()
  const [entries, setEntries] = useState<AuditEntry[] | null>(null)
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(true)
  const [failed, setFailed] = useState(false)

  async function load(beforeId?: number) {
    const result = await auditLog(beforeId)
    setBusy(false)
    setFailed(!result.ok)
    if (!result.ok) return
    setEntries((last) =>
      beforeId === undefined ? result.value : [...(last ?? []), ...result.value],
    )
    setMore(result.value.length === AUDIT_PAGE)
  }

  useEffect(() => {
    let current = true
    void auditLog().then((result) => {
      if (!current) return
      setBusy(false)
      setFailed(!result.ok)
      if (!result.ok) return
      setEntries(result.value)
      setMore(result.value.length === AUDIT_PAGE)
    })
    return () => {
      current = false
    }
  }, [])

  const when = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : i18n.language, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  const who = ({ actorId }: AuditEntry) =>
    actorId === null
      ? t('admin.log.nobody')
      : actorId === ownId
        ? t('admin.log.you')
        : actorId.slice(0, 8)

  return (
    <section className="admin-section" aria-labelledby="admin-log">
      <h2 className="h-m" id="admin-log">
        {t('admin.log.title')}
      </h2>
      <p className="screen-note">{t('admin.log.intro')}</p>
      {entries?.length === 0 ? <p className="screen-text">{t('admin.log.empty')}</p> : null}
      {entries?.length ? (
        <ul className="card card--flush row-list admin-log">
          {entries.map((entry) => (
            <li key={entry.id} className="admin-log__row">
              <b>
                {t(`admin.log.${entry.action}`)} · {entry.table}
              </b>
              <span className="admin-log__meta">
                <time dateTime={entry.at}>{when.format(new Date(entry.at))}</time> · {who(entry)}
              </span>
              <details>
                <summary>{t('admin.log.details')}</summary>
                <pre>
                  {JSON.stringify(
                    { row: entry.rowId, before: entry.before, after: entry.after },
                    null,
                    2,
                  )}
                </pre>
              </details>
            </li>
          ))}
        </ul>
      ) : null}
      {failed ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('admin.failed')}
        </p>
      ) : null}
      {busy && !entries ? (
        <p className="screen-note" aria-busy="true">
          {t('admin.loading')}
        </p>
      ) : null}
      {more || failed ? (
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || !online}
          onClick={() => {
            setBusy(true)
            void load(failed && !entries ? undefined : entries?.at(-1)?.id)
          }}
        >
          {t(failed ? 'admin.retry' : 'admin.log.more')}
        </button>
      ) : null}
    </section>
  )
}
