import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { auditFor, type AuditEntry } from '../../../lib/api/staff'

/**
 * What staff changed about a quest and its checkpoints (M9 task 3, part 3d), or a library route
 * (M12 task 3), from the audit log: newest first, who and when. Admins only, as the log is.
 */
export function QuestHistory({ ownId, rowIds }: { ownId: string; rowIds: string[] }) {
  const { t, i18n } = useTranslation()
  const [entries, setEntries] = useState<AuditEntry[] | null>(null)
  const key = rowIds.join(',')

  useEffect(() => {
    let current = true
    void auditFor(key ? key.split(',') : []).then((result) => {
      if (current && result.ok) setEntries(result.value)
    })
    return () => {
      current = false
    }
  }, [key])

  const when = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : i18n.language, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  const who = (entry: AuditEntry) =>
    entry.actorId === null
      ? t('admin.log.nobody')
      : entry.actorId === ownId
        ? t('admin.log.you')
        : entry.actorId.slice(0, 8)

  return (
    <section className="admin-section" aria-labelledby="quest-history">
      <h2 className="h-m" id="quest-history">
        {t('admin.quests.history')}
      </h2>
      {entries?.length === 0 ? <p className="screen-note">{t('admin.log.empty')}</p> : null}
      {entries?.length ? (
        <ul className="card card--flush row-list admin-log">
          {entries.map((entry) => (
            <li key={entry.id} className="admin-log__row">
              <b>
                {t(`admin.log.${entry.action}`)} ·{' '}
                {t(
                  entry.table === 'quests'
                    ? 'admin.quests.historyQuest'
                    : entry.table === 'routes'
                      ? 'admin.routes.historyRoute'
                      : 'admin.quests.historyCheckpoint',
                )}
              </b>
              <span className="admin-log__meta">
                <time dateTime={entry.at}>{when.format(new Date(entry.at))}</time> · {who(entry)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
