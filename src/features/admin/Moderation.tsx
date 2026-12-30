import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { useToast } from '../../components/toast/toastContext'
import {
  answerGroupResetReview,
  answerMessageRemovalReview,
  answerReview,
  dismissReport,
  liftSuspension,
  reviewWaiting,
  type GroupPart,
  type GroupResetReview,
  type MessageRemovalReview,
  type QueuedReport,
  type RunningSuspension,
} from '../../lib/api/moderation'
import { GroupBadge } from '../groups/GroupRow'
import { DeleteMessageSheet } from './DeleteMessageSheet'
import { CheckinReviews, StuckReviews } from './CheckinReviews'
import { ReportedPhoto } from './ReportedPhoto'
import { ResetGroupSheet } from './ResetGroupSheet'
import { useOnline } from '../../pwa/useOnline'
import { SuspendSheet } from './SuspendSheet'
import { useModeration } from './useModeration'
import type { KinErrorKey } from '../../lib/api/kin'

function useDateTime() {
  const { i18n } = useTranslation()
  const format = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : i18n.language, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  return (at: string) => format.format(new Date(at))
}

/**
 * What moderators do (RK-108, RK-225): the open reports, oldest first, and the running
 * suspensions with their reviews. The database shows a moderator neither their own case nor who
 * reported, and refuses everything without the second factor.
 */
export function Moderation() {
  const { t } = useTranslation()
  const { state, reload } = useModeration()

  return (
    <>
      {state.status === 'ready' ? <StuckReviews /> : null}
      <section className="admin-section" aria-labelledby="admin-queue">
        <h2 className="h-m" id="admin-queue">
          {t('admin.queue.title')}
        </h2>
        <p className="screen-note">{t('admin.queue.intro')}</p>
        {state.status === 'loading' ? (
          <p className="screen-note" aria-busy="true">
            {t('admin.loading')}
          </p>
        ) : null}
        {state.status === 'error' ? (
          <>
            <p className="form-msg" role="alert">
              <Icon name="alert" />
              {t('admin.failed')}
            </p>
            <button type="button" className="btn btn-ghost" onClick={reload}>
              {t('admin.retry')}
            </button>
          </>
        ) : null}
        {state.status === 'ready' && state.reports.length === 0 ? (
          <p className="screen-text">{t('admin.queue.empty')}</p>
        ) : null}
        {state.status === 'ready' && state.reports.length > 0 ? (
          <ul className="mod-list">
            {state.reports.map((report) => (
              <ReportCard key={report.id} report={report} onChanged={reload} />
            ))}
          </ul>
        ) : null}
      </section>
      {state.status === 'ready' && state.resets.length > 0 ? (
        <section className="admin-section" aria-labelledby="admin-resets">
          <h2 className="h-m" id="admin-resets">
            {t('admin.resets.title')}
          </h2>
          <ul className="mod-list">
            {state.resets.map((reset) => (
              <ResetCard key={reset.id} reset={reset} onChanged={reload} />
            ))}
          </ul>
        </section>
      ) : null}
      {state.status === 'ready' && state.removals.length > 0 ? (
        <section className="admin-section" aria-labelledby="admin-removals">
          <h2 className="h-m" id="admin-removals">
            {t('admin.removals.title')}
          </h2>
          <ul className="mod-list">
            {state.removals.map((removal) => (
              <RemovalCard key={removal.id} removal={removal} onChanged={reload} />
            ))}
          </ul>
        </section>
      ) : null}
      {/* Quests whose check-ins were flagged (M10 task 5). */}
      {state.status === 'ready' ? <CheckinReviews /> : null}
      {state.status === 'ready' ? (
        <section className="admin-section" aria-labelledby="admin-suspensions">
          <h2 className="h-m" id="admin-suspensions">
            {t('admin.suspensions.title')}
          </h2>
          {state.suspensions.length === 0 ? (
            <p className="screen-text">{t('admin.suspensions.empty')}</p>
          ) : (
            <ul className="mod-list">
              {state.suspensions.map((suspension) => (
                <SuspensionCard key={suspension.id} suspension={suspension} onChanged={reload} />
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </>
  )
}

/** A final step that takes a second tap, gold like the app's others. */
function TwoTapButton({
  label,
  confirm,
  disabled,
  onConfirm,
}: {
  label: string
  confirm: string
  disabled: boolean
  onConfirm: () => void
}) {
  const [armed, setArmed] = useState(false)
  return (
    <button
      type="button"
      className={armed ? 'btn btn-ghost is-armed' : 'btn btn-ghost'}
      disabled={disabled}
      onClick={() => {
        setArmed(!armed)
        if (armed) onConfirm()
      }}
      onBlur={() => setArmed(false)}
    >
      {armed ? confirm : label}
    </button>
  )
}

function Who({ name, handle }: { name: string; handle: string | null }) {
  return (
    <h3 className="mod-card__who">
      {name}
      {handle ? <span className="mod-card__handle">@{handle}</span> : null}
    </h3>
  )
}

function ReportCard({ report, onChanged }: { report: QueuedReport; onChanged: () => void }) {
  const { t } = useTranslation()
  const sheet = useSheet()
  const toast = useToast()
  const online = useOnline()
  const when = useDateTime()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const name = report.riderName ?? t('kin.aRider')
  const { evidence } = report
  const renamed = evidence.displayName !== undefined && evidence.displayName !== report.riderName

  async function dismiss() {
    setBusy(true)
    setFailed(false)
    const result = await dismissReport(report.id)
    setBusy(false)
    if (!result.ok) return setFailed(true)
    toast(t(result.value === 'done' ? 'admin.queue.dismissed' : 'admin.queue.notOpen'), {
      icon: result.value === 'done' ? 'check' : 'info',
    })
    onChanged()
  }

  return (
    <li className="card mod-card">
      <p className="mod-card__meta">
        {t(`report.reasons.${report.reason}`)} · {t(`admin.queue.context.${report.context}`)} ·{' '}
        <time dateTime={report.at}>{when(report.at)}</time>
      </p>
      <Who name={name} handle={report.riderHandle} />
      {renamed ? (
        <p className="mod-card__line">
          {t('admin.queue.nameThen', {
            name: evidence.handle
              ? `${evidence.displayName} @${evidence.handle}`
              : evidence.displayName,
          })}
        </p>
      ) : null}
      {report.context === 'rideOut' && evidence.destination ? (
        <p className="mod-card__line">
          {t('admin.queue.ride', {
            destination: evidence.destination,
            date: evidence.departsAt ? when(evidence.departsAt) : '',
          })}
        </p>
      ) : null}
      {report.context === 'group' && evidence.groupName ? (
        <p className="mod-card__line">{t('admin.queue.group', { name: evidence.groupName })}</p>
      ) : null}
      {report.context === 'group' && evidence.groupPart ? (
        <p className="mod-card__line mod-card__line--sun">
          {t('admin.queue.groupPart', { part: t(`admin.reset.parts.${evidence.groupPart}`) })}
        </p>
      ) : null}
      {report.context === 'group' && evidence.groupPhoto ? (
        <div className="mod-card__photo">
          <GroupBadge name={evidence.groupName ?? '?'} photoPath={evidence.groupPhoto} large />
          <span className="mod-card__line">{t('admin.queue.groupPhoto')}</span>
        </div>
      ) : null}
      {report.context === 'group' && evidence.groupDescription ? (
        <p className="mod-card__line">
          {t('admin.queue.groupDescription', { description: evidence.groupDescription })}
        </p>
      ) : null}
      {report.context === 'message' && evidence.groupName ? (
        <p className="mod-card__line">{t('admin.queue.chat', { name: evidence.groupName })}</p>
      ) : null}
      {report.context === 'message' && evidence.messages?.length ? (
        <div>
          <h4 className="mod-card__label">{t('admin.queue.messages')}</h4>
          <ol className="mod-messages">
            {evidence.messages.map((message) => {
              const reported = message.id === evidence.messageId
              return (
                <li
                  key={message.id}
                  className={reported ? 'mod-messages__item is-reported' : 'mod-messages__item'}
                >
                  <p className="mod-card__meta">
                    {message.sender ?? t('kin.aRider')} ·{' '}
                    <time dateTime={message.at}>{when(message.at)}</time>
                    {reported ? (
                      <span className="mod-card__line--sun"> · {t('admin.queue.reported')}</span>
                    ) : null}
                  </p>
                  <p className="mod-card__quote">
                    {message.kind === 'text'
                      ? message.body
                      : t(`admin.queue.kinds.${message.kind}`)}
                  </p>
                  {reported && message.kind === 'photo' ? (
                    <ReportedPhoto reportId={report.id} />
                  ) : null}
                </li>
              )
            })}
          </ol>
        </div>
      ) : null}
      {evidence.rideNote ? (
        <p className="mod-card__line">{t('admin.queue.rideNote', { note: evidence.rideNote })}</p>
      ) : null}
      {report.review ? (
        <div>
          <h4 className="mod-card__label">{t('admin.queue.review.asked')}</h4>
          <p className="mod-card__line">{t(`admin.queue.review.${report.review.earlier}`)}</p>
          {report.review.note ? <p className="mod-card__quote">{report.review.note}</p> : null}
          {report.review.byMe ? (
            <p className="mod-card__line mod-card__line--sun">{t('admin.queue.review.byMe')}</p>
          ) : null}
        </div>
      ) : null}
      <div>
        <h4 className="mod-card__label">{t('admin.queue.note')}</h4>
        <p className="mod-card__quote">{report.note ?? t('admin.queue.noNote')}</p>
      </div>
      <p className="mod-card__meta">
        {t('admin.queue.openReports', { count: report.openReports })} ·{' '}
        {t('admin.queue.handledReports', { count: report.handledReports })} ·{' '}
        {t('admin.queue.suspensions', { count: report.suspensions })}
      </p>
      {report.suspended ? (
        <p className="mod-card__line mod-card__line--sun">
          {report.suspendedUntil
            ? t('admin.queue.suspendedUntil', { date: when(report.suspendedUntil) })
            : t('admin.queue.suspendedForGood')}
        </p>
      ) : null}
      {failed ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('admin.failed')}
        </p>
      ) : null}
      <div className="mod-card__actions">
        <TwoTapButton
          label={t('admin.queue.dismiss')}
          confirm={t('admin.queue.dismissConfirm')}
          disabled={busy || !online}
          onConfirm={() => void dismiss()}
        />
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !online}
          onClick={() =>
            sheet.open(<SuspendSheet report={report.id} name={name} onDone={onChanged} />, {
              label: t('admin.suspend.title', { name }),
            })
          }
        >
          {t('admin.queue.suspend')}
        </button>
        {report.context === 'group' ? (
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy || !online}
            onClick={() =>
              sheet.open(
                <ResetGroupSheet
                  report={report.id}
                  parts={(['name', 'description', 'photo'] as GroupPart[]).filter(
                    (part) =>
                      (part !== 'description' || evidence.groupDescription) &&
                      (part !== 'photo' || evidence.groupPhoto),
                  )}
                  reported={evidence.groupPart}
                  onDone={onChanged}
                />,
                { label: t('admin.reset.title') },
              )
            }
          >
            {t('admin.queue.reset')}
          </button>
        ) : null}
        {report.context === 'message' && evidence.messageId !== undefined ? (
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy || !online}
            onClick={() =>
              sheet.open(<DeleteMessageSheet report={report.id} onDone={onChanged} />, {
                label: t('admin.deleteMessage.title'),
              })
            }
          >
            {t('admin.queue.deleteMessage')}
          </button>
        ) : null}
      </div>
    </li>
  )
}

function SuspensionCard({
  suspension,
  onChanged,
}: {
  suspension: RunningSuspension
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const when = useDateTime()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<KinErrorKey | null>(null)
  const waiting = reviewWaiting(suspension)

  async function run(
    action: () => Promise<{ ok: true; value?: unknown } | { ok: false; error: KinErrorKey }>,
    done: 'admin.suspensions.kept' | 'admin.suspensions.lifted',
  ) {
    setBusy(true)
    setFailed(null)
    const result = await action()
    setBusy(false)
    if (!result.ok) return setFailed(result.error)
    const happened = result.value === 'done' || result.value === true
    toast(t(happened ? done : 'admin.suspensions.notWaiting'), {
      icon: happened ? 'check' : 'info',
    })
    onChanged()
  }

  return (
    <li className="card mod-card">
      <Who name={suspension.riderName ?? t('kin.aRider')} handle={suspension.riderHandle} />
      <p className="mod-card__meta">
        {suspension.until
          ? t('admin.queue.suspendedUntil', { date: when(suspension.until) })
          : t('admin.queue.suspendedForGood')}{' '}
        · {t('admin.suspensions.since', { date: when(suspension.from) })}
        {suspension.mine ? <> · {t('admin.suspensions.mine')}</> : null}
      </p>
      <p className="mod-card__quote">{suspension.reason}</p>
      {waiting ? (
        <div className="mod-card__review">
          <h4 className="mod-card__label">{t('admin.suspensions.review')}</h4>
          <p className="mod-card__quote">{suspension.reviewNote ?? t('admin.queue.noNote')}</p>
          {suspension.mine ? <p className="kin-note">{t('admin.suspensions.mineReview')}</p> : null}
        </div>
      ) : null}
      {suspension.reviewAnswer === 'kept' ? (
        <p className="mod-card__line">{t('admin.suspensions.reviewKept')}</p>
      ) : null}
      {failed ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {failed === 'staff' ? t('kin.errors.staff') : t('admin.failed')}
        </p>
      ) : null}
      <div className="mod-card__actions">
        {waiting ? (
          <>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy || !online}
              onClick={() =>
                void run(() => answerReview(suspension.id, false), 'admin.suspensions.kept')
              }
            >
              {t('admin.suspensions.keep')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !online}
              onClick={() =>
                void run(() => answerReview(suspension.id, true), 'admin.suspensions.lifted')
              }
            >
              {t('admin.suspensions.liftReview')}
            </button>
          </>
        ) : (
          <TwoTapButton
            label={t('admin.suspensions.lift')}
            confirm={t('admin.suspensions.liftConfirm')}
            disabled={busy || !online}
            onConfirm={() =>
              void run(() => liftSuspension(suspension.riderId), 'admin.suspensions.lifted')
            }
          />
        )}
      </div>
    </li>
  )
}

/**
 * A group's reset its owner asked to have reviewed (task 9): what it replaced, why, the owner's
 * words; Keep or Restore. Better left to a moderator who didn't make it.
 */
function ResetCard({ reset, onChanged }: { reset: GroupResetReview; onChanged: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const when = useDateTime()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function answer(restore: boolean) {
    setBusy(true)
    setFailed(false)
    const result = await answerGroupResetReview(reset.id, restore)
    setBusy(false)
    if (!result.ok) return setFailed(true)
    toast(
      t(result.value === 'notAsked' ? 'admin.resets.notAsked' : `admin.resets.${result.value}`),
      { icon: result.value === 'notAsked' ? 'info' : 'check' },
    )
    onChanged()
  }

  const before =
    reset.part === 'photo'
      ? t('admin.resets.photoBefore')
      : (reset.before ?? t('admin.resets.nothingBefore'))

  return (
    <li className="card mod-card">
      <p className="mod-card__meta">
        {t(`admin.reset.parts.${reset.part}`)} ·{' '}
        <time dateTime={reset.askedAt}>{when(reset.askedAt)}</time>
      </p>
      <p className="mod-card__line">{t('admin.resets.group', { name: reset.groupName })}</p>
      <p className="mod-card__line">{t('admin.resets.before', { before })}</p>
      <p className="mod-card__line">{t('admin.resets.reason', { reason: reset.reason })}</p>
      <div>
        <h4 className="mod-card__label">{t('admin.resets.note')}</h4>
        <p className="mod-card__quote">{reset.note ?? t('admin.queue.noNote')}</p>
      </div>
      {reset.mine ? (
        <p className="mod-card__line mod-card__line--sun">{t('admin.resets.mine')}</p>
      ) : null}
      {failed ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('admin.failed')}
        </p>
      ) : null}
      <div className="mod-card__actions">
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || !online}
          onClick={() => void answer(false)}
        >
          {t('admin.resets.keep')}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !online}
          onClick={() => void answer(true)}
        >
          {t('admin.resets.restore')}
        </button>
      </div>
    </li>
  )
}

function RemovalCard({
  removal,
  onChanged,
}: {
  removal: MessageRemovalReview
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const when = useDateTime()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const name = removal.riderName ?? t('kin.aRider')

  async function answer(restore: boolean) {
    setBusy(true)
    setFailed(false)
    const result = await answerMessageRemovalReview(removal.id, restore)
    setBusy(false)
    if (!result.ok) return setFailed(true)
    toast(t(`admin.removals.${result.value}`), {
      icon: result.value === 'kept' || result.value === 'restored' ? 'check' : 'info',
    })
    onChanged()
  }

  return (
    <li className="card mod-card">
      <p className="mod-card__meta">
        {t('admin.queue.context.message')} ·{' '}
        <time dateTime={removal.askedAt}>{when(removal.askedAt)}</time>
      </p>
      <Who name={name} handle={removal.riderHandle} />
      {removal.groupName ? (
        <p className="mod-card__line">{t('admin.queue.chat', { name: removal.groupName })}</p>
      ) : null}
      <div>
        <h4 className="mod-card__label">{t('admin.removals.message')}</h4>
        <p className="mod-card__quote">
          {removal.kind === 'text'
            ? (removal.body ?? t('admin.removals.noCopy'))
            : t(`admin.queue.kinds.${removal.kind}`)}
        </p>
        {removal.kind === 'photo' && removal.reportId ? (
          <ReportedPhoto reportId={removal.reportId} />
        ) : null}
      </div>
      <p className="mod-card__line">{t('admin.resets.reason', { reason: removal.reason })}</p>
      <div>
        <h4 className="mod-card__label">{t('admin.removals.note')}</h4>
        <p className="mod-card__quote">{removal.note ?? t('admin.queue.noNote')}</p>
      </div>
      {removal.mine ? (
        <p className="mod-card__line mod-card__line--sun">{t('admin.removals.mine')}</p>
      ) : null}
      {failed ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('admin.failed')}
        </p>
      ) : null}
      <div className="mod-card__actions">
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || !online}
          onClick={() => void answer(false)}
        >
          {t('admin.removals.keep')}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={
            busy ||
            !online ||
            (removal.kind === 'photo' ? !removal.reportId : removal.body === null)
          }
          onClick={() => void answer(true)}
        >
          {t('admin.removals.restore')}
        </button>
      </div>
    </li>
  )
}
