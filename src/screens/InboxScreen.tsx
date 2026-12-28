import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { QuietEmpty } from '../components/screen/QuietEmpty'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { INBOX_ICONS, inboxAge, inboxTarget, inboxText } from '../features/inbox/inboxEntry'
import { useInbox } from '../features/inbox/useInbox'
import { KinMessage } from '../features/kin/KinMessage'
import { useLiveNow } from '../features/live/liveContext'
import { AskAgainButton } from '../features/report/AskAgainSheet'
import { ReportButton } from '../features/report/ReportSheet'
import { markInboxRead, type InboxEntry } from '../lib/api/inbox'
import { reportFromInbox } from '../lib/api/reports'
import type { KinErrorKey } from '../lib/api/kin'
import { useOnline } from '../pwa/useOnline'
import '../features/inbox/Inbox.css'

/** The inbox behind Home's bell (RK-212): what other riders did, newest first, kept 30 days. */
export function InboxScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()

  return (
    <SubScreen title={t('inbox.title')} fallback={paths.home}>
      {status === 'signedIn' ? (
        <Inbox />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('inbox.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}

function Inbox() {
  const { t } = useTranslation()
  const online = useOnline()
  const { state, reload } = useInbox()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<KinErrorKey | null>(null)

  async function markAll() {
    setBusy(true)
    setError(null)
    const result = await markInboxRead()
    setBusy(false)
    if (result.ok) reload()
    else setError(result.error)
  }

  if (state.status === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('inbox.loading')}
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
  if (state.entries.length === 0) {
    return <QuietEmpty icon="bell" text={t('inbox.empty')} />
  }

  return (
    <>
      <ul className="card card--flush row-list inbox-list">
        {state.entries.map((entry) => (
          <li key={entry.id}>
            <InboxRow entry={entry} />
          </li>
        ))}
      </ul>
      {state.entries.some((entry) => !entry.read) ? (
        <button
          type="button"
          className="link-btn"
          disabled={!online || busy}
          onClick={() => void markAll()}
        >
          {t('inbox.markAll')}
        </button>
      ) : null}
      <KinMessage error={error} />
      <p className="screen-note">{t('inbox.kept')}</p>
    </>
  )
}

function InboxRow({ entry }: { entry: InboxEntry }) {
  const { t, i18n } = useTranslation()
  const now = useLiveNow()
  const target = inboxTarget(entry)
  const className = entry.read ? 'inbox-row' : 'inbox-row is-unread'
  const content = (
    <>
      <Icon name={INBOX_ICONS[entry.kind]} />
      <span className="inbox-row__text">
        <span className="inbox-row__line">{inboxText(entry, t)}</span>
        {/* Why check-ins weren't counted: here and on the quest's page, never in a push. */}
        {entry.note ? <span className="inbox-row__note">{entry.note}</span> : null}
        <span className="inbox-row__age">{inboxAge(entry.at, now, i18n.language)}</span>
      </span>
      {entry.read ? null : (
        <span className="inbox-row__dot" role="img" aria-label={t('inbox.unreadOne')} />
      )}
    </>
  )

  if (!target) {
    return (
      <div className={className}>
        {content}
        {entry.kind === 'rideRemoved' ? (
          // D74: the ride can't be opened any more, so it is reported from here.
          <ReportButton
            label={t('report.ride')}
            send={(reason, note) => reportFromInbox(entry.id, reason, note)}
          />
        ) : null}
        {entry.kind === 'reportActioned' || entry.kind === 'reportDismissed' ? (
          // DSA Art. 16(5): the outcome, and how to disagree.
          <AskAgainButton entryId={entry.id} />
        ) : null}
      </div>
    )
  }
  return (
    <Link
      to={target}
      className={className}
      onClick={() => {
        // Opening it is reading it. If this fails, it just stays unread.
        if (!entry.read) void markInboxRead(entry.id)
      }}
    >
      {content}
    </Link>
  )
}
