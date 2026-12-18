import type { ParseKeys } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { useToast } from '../../components/toast/toastContext'
import {
  answerGroupInvite,
  askToJoin,
  joinGroup,
  leaveGroup,
  type Group,
  type GroupAnswer,
} from '../../lib/api/groups'
import { useOnline } from '../../pwa/useOnline'
import { useLongDate } from '../kin/useLongDate'
import { pendingText, type JoinWay } from './groupText'
import '../../screens/KinScreen.css'
import './Groups.css'

/** Answers that leave the rider out, said in the sheet. */
const OUT: readonly GroupAnswer[] = [
  'unavailable',
  'notReady',
  'limit',
  'dailyLimit',
  'full',
  'tooSoon',
  'notInvited',
  'invited',
]

/**
 * Before joining, asking or accepting (D53, DESIGN.md): members will see the rider's name, photo
 * and @handle, even with a private profile, and see theirs; a change still waiting says when the
 * group becomes more open (D71). `onDone` hears every answer, so the screen reads again.
 */
export function JoinSheet({
  group,
  way,
  onDone,
}: {
  group: Group
  way: JoinWay
  onDone: (answer: GroupAnswer) => void
}) {
  const { t } = useTranslation()
  const { close } = useSheet()
  const toast = useToast()
  const online = useOnline()
  const date = useLongDate()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const pending = pendingText(group, t, date)

  async function go() {
    setBusy(true)
    setProblem(null)
    const result =
      way === 'join'
        ? await joinGroup(group.id)
        : way === 'ask'
          ? await askToJoin(group.id)
          : await answerGroupInvite(group.id, true)
    setBusy(false)
    if (!result.ok) {
      setProblem(t(`groups.errors.${result.error}`))
      return
    }
    const { answer, askAgainAt } = result.value
    if (OUT.includes(answer)) {
      setProblem(
        t(`groups.join.answers.${answer}` as ParseKeys, {
          date: askAgainAt ? date(askAgainAt) : '',
        }) as string,
      )
    } else {
      close()
      if (answer === 'requested') toast(t('groups.join.requested'), { icon: 'send' })
      else toast(t('groups.join.joined'), { icon: 'groups' })
    }
    onDone(answer)
  }

  return (
    <div className="wrap kin-sheet">
      <h2 className="h-m">
        {t(way === 'ask' ? 'groups.join.titleAsk' : 'groups.join.title', { group: group.name })}
      </h2>
      <div className="group-sheet__lines">
        <p className="kin-note">{t('groups.join.privacy')}</p>
        {way === 'ask' ? <p className="kin-note">{t('groups.join.askNote')}</p> : null}
        {pending ? <p className="group-pending">{pending}</p> : null}
      </div>
      {problem ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {problem}
        </p>
      ) : null}
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy || !online}
        aria-busy={busy}
        onClick={() => void go()}
      >
        {t(`groups.join.${way}`)}
      </button>
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>
        {t('groups.join.cancel')}
      </button>
    </div>
  )
}

/**
 * Leave a group, or take a request back (D53): it says what happens first. Nobody is told. An
 * owner's group passes to the longest-serving admin, else member; the last one out deletes it.
 * `onLeft` leaves the screen with a replacing navigation, which also closes the sheet (an
 * invite-only group can't be opened any more); `onDone` hears every other answer.
 */
export function LeaveSheet({
  group,
  onLeft,
  onDone,
}: {
  group: Group
  onLeft: () => void
  onDone: () => void
}) {
  const { t } = useTranslation()
  const { close } = useSheet()
  const toast = useToast()
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const withdraw = group.myStatus === 'requested'

  async function go() {
    setBusy(true)
    setProblem(null)
    const result = await leaveGroup(group.id)
    setBusy(false)
    if (!result.ok) {
      setProblem(t(`groups.errors.${result.error}`))
      return
    }
    if (result.value.answer === 'left') {
      toast(t('groups.leave.left'))
      onLeft()
      return
    }
    close()
    if (result.value.answer === 'withdrawn') toast(t('groups.leave.withdrawn'))
    onDone()
  }

  const lines = withdraw
    ? [t('groups.leave.withdrawText')]
    : [
        t('groups.leave.text'),
        ...(group.myRole === 'owner'
          ? [group.members <= 1 ? t('groups.leave.last') : t('groups.leave.owner')]
          : []),
      ]

  return (
    <div className="wrap kin-sheet">
      <h2 className="h-m">
        {withdraw
          ? t('groups.leave.withdrawTitle')
          : t('groups.leave.title', { group: group.name })}
      </h2>
      <div className="group-sheet__lines">
        {lines.map((line) => (
          <p key={line} className="kin-note">
            {line}
          </p>
        ))}
      </div>
      {problem ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {problem}
        </p>
      ) : null}
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy || !online}
        aria-busy={busy}
        onClick={() => void go()}
      >
        {withdraw ? t('groups.leave.withdrawConfirm') : t('groups.leave.confirm')}
      </button>
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>
        {t('groups.leave.cancel')}
      </button>
    </div>
  )
}
