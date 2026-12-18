import type { ParseKeys } from 'i18next'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { useToast } from '../../components/toast/toastContext'
import {
  answerJoinRequest,
  handOverGroup,
  inviteToGroup,
  JOIN_MODES,
  removeFromGroup,
  setGroupRole,
  setJoinMode,
  type AdminAnswer,
  type GroupMember,
  type GroupPage,
  type GroupResult,
  type JoinMode,
} from '../../lib/api/groups'
import { listMyKin, type Kin } from '../../lib/api/kin'
import { useOnline } from '../../pwa/useOnline'
import { RiderRow } from '../kin/RiderRow'
import { useLongDate } from '../kin/useLongDate'
import { ChoiceGroup } from '../profile/ChoiceGroup'
import '../../screens/KinScreen.css'
import './Groups.css'

/**
 * Groups for owners and admins (M7 task 8, RK-222; DESIGN.md, Groups): requests on top, invites,
 * what can be done about a member, inviting friends, and who can get in. The database checks
 * every rule again (supabase/migrations/*_groups.sql); nobody is told of a decline, a removal or
 * a ban.
 */

const name = (member: Pick<GroupMember, 'displayName'>, aRider: string) =>
  member.displayName ?? aRider

/** Runs one action: busy while it runs, a message when it didn't work. */
function useAction() {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  async function act<T>(run: () => Promise<GroupResult<T>>): Promise<T | null> {
    setBusy(true)
    setProblem(null)
    const result = await run()
    setBusy(false)
    if (!result.ok) {
      setProblem(t(`groups.errors.${result.error}`))
      return null
    }
    return result.value
  }
  return { busy, problem, setProblem, act }
}

function Problem({ text }: { text: string | null }) {
  if (!text) return null
  return (
    <p className="form-msg" role="alert">
      <Icon name="alert" />
      {text}
    </p>
  )
}

/** Requests, on top (DESIGN.md): Accept and Decline, equal, under each rider. */
export function GroupRequests({
  group,
  members,
  onChanged,
}: {
  group: GroupPage
  members: GroupMember[]
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const requests = members.filter((member) => member.status === 'requested')
  if (requests.length === 0) return null
  return (
    <section className="card kin-card group-requests" aria-labelledby="group-requests">
      <h2 className="h-m" id="group-requests">
        {t('groups.admin.requests', { count: requests.length })}
      </h2>
      <ul className="kin-list__items">
        {requests.map((rider) => (
          <RequestRow key={rider.id} group={group} rider={rider} onChanged={onChanged} />
        ))}
      </ul>
    </section>
  )
}

function RequestRow({
  group,
  rider,
  onChanged,
}: {
  group: GroupPage
  rider: GroupMember
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const date = useLongDate()
  const { busy, problem, setProblem, act } = useAction()
  const who = name(rider, t('kin.aRider'))

  async function answer(accept: boolean) {
    const result = await act(() => answerJoinRequest(group.id, rider.id, accept))
    if (result === null) return
    if (result === 'joined') toast(t('groups.admin.joinedToast', { name: who }), { icon: 'groups' })
    else if (result === 'declined') toast(t('groups.admin.declinedToast'))
    else
      return setProblem(t(`groups.admin.answers.${result}` as ParseKeys, { name: who }) as string)
    onChanged()
  }

  return (
    <RiderRow
      rider={{
        id: rider.id,
        handle: rider.handle ?? undefined,
        displayName: rider.displayName,
        avatarPath: rider.avatarPath,
      }}
      detail={rider.askedAt ? t('groups.admin.askedOn', { date: date(rider.askedAt) }) : undefined}
    >
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy || !online}
        onClick={() => void answer(true)}
      >
        {t('groups.admin.accept')}
      </button>
      <button
        type="button"
        className="btn btn-ghost"
        disabled={busy || !online}
        onClick={() => void answer(false)}
      >
        {t('groups.admin.decline')}
      </button>
      <Problem text={problem} />
    </RiderRow>
  )
}

/** Invites an owner or admin may see (the friends who sent them can), with Cancel invite. */
export function GroupInvited({
  group,
  members,
  onChanged,
}: {
  group: GroupPage
  members: GroupMember[]
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const invited = members.filter((member) => member.status === 'invited')
  if (invited.length === 0) return null
  return (
    <section className="group-section" aria-labelledby="group-invited">
      <h2 className="eyebrow" id="group-invited">
        {t('groups.admin.invited')}
      </h2>
      <ul className="kin-list__items">
        {invited.map((rider) => (
          <InvitedRow key={rider.id} group={group} rider={rider} onChanged={onChanged} />
        ))}
      </ul>
    </section>
  )
}

function InvitedRow({
  group,
  rider,
  onChanged,
}: {
  group: GroupPage
  rider: GroupMember
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const { busy, problem, act } = useAction()

  async function cancel() {
    const result = await act(() => removeFromGroup(group.id, rider.id, false))
    if (result === null) return
    toast(t('groups.admin.inviteCancelled'))
    onChanged()
  }

  return (
    <RiderRow
      rider={{
        id: rider.id,
        handle: rider.handle ?? undefined,
        displayName: rider.displayName,
        avatarPath: rider.avatarPath,
      }}
    >
      <button
        type="button"
        className="link-btn"
        disabled={busy || !online}
        onClick={() => void cancel()}
      >
        {t('groups.admin.cancelInvite')}
      </button>
      <Problem text={problem} />
    </RiderRow>
  )
}

type MemberStep = 'choose' | 'remove' | 'ban' | 'handOver'

/**
 * What an owner or admin can do about one member (DESIGN.md): the owner makes them an admin or a
 * member again, or hands the group over; both remove or ban. Remove, Ban and Hand over say what
 * happens first; only Ban is red.
 */
function MemberSheet({
  group,
  member,
  onChanged,
}: {
  group: GroupPage
  member: GroupMember
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const { close } = useSheet()
  const toast = useToast()
  const online = useOnline()
  const { busy, problem, setProblem, act } = useAction()
  const [step, setStep] = useState<MemberStep>('choose')
  const who = name(member, t('kin.aRider'))
  const owner = group.myRole === 'owner'

  async function done(run: () => Promise<GroupResult<AdminAnswer>>, said: string) {
    const result = await act(run)
    if (result === null) return
    if (result === 'tooManyAdmins' || result === 'notReady' || result === 'notMember') {
      setProblem(t(`groups.admin.answers.${result}`, { name: who }))
      onChanged()
      return
    }
    close()
    toast(said)
    onChanged()
  }

  const disabled = busy || !online
  let body
  if (step === 'choose') {
    body = (
      <>
        {owner ? (
          <button
            type="button"
            className="btn btn-ghost"
            disabled={disabled}
            onClick={() =>
              void done(
                () =>
                  setGroupRole(group.id, member.id, member.role === 'admin' ? 'member' : 'admin'),
                t(member.role === 'admin' ? 'groups.admin.unmadeAdmin' : 'groups.admin.madeAdmin', {
                  name: who,
                }),
              )
            }
          >
            {member.role === 'admin' ? t('groups.admin.unmakeAdmin') : t('groups.admin.makeAdmin')}
          </button>
        ) : null}
        {owner ? (
          <button
            type="button"
            className="btn btn-ghost"
            disabled={disabled}
            onClick={() => setStep('handOver')}
          >
            {t('groups.admin.handOver')}
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn-ghost"
          disabled={disabled}
          onClick={() => setStep('remove')}
        >
          {t('groups.admin.remove')}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={disabled}
          onClick={() => setStep('ban')}
        >
          {t('groups.admin.ban')}
        </button>
      </>
    )
  } else {
    const confirm =
      step === 'remove'
        ? {
            text: t('groups.admin.removeText', { name: who }),
            label: t('groups.admin.removeConfirm'),
            className: 'btn btn-primary',
            run: () =>
              done(
                () => removeFromGroup(group.id, member.id, false),
                t('groups.admin.removed', { name: who }),
              ),
          }
        : step === 'ban'
          ? {
              text: t('groups.admin.banText', { name: who }),
              label: t('groups.admin.banConfirm'),
              className: 'btn btn-danger',
              run: () =>
                done(
                  () => removeFromGroup(group.id, member.id, true),
                  t('groups.admin.banned', { name: who }),
                ),
            }
          : {
              text: t('groups.admin.handOverText', { name: who }),
              label: t('groups.admin.handOverConfirm'),
              className: 'btn btn-primary',
              run: () =>
                done(
                  () => handOverGroup(group.id, member.id),
                  t('groups.admin.handedOver', { name: who }),
                ),
            }
    body = (
      <>
        <p className="kin-note">{confirm.text}</p>
        <button
          type="button"
          className={confirm.className}
          disabled={disabled}
          aria-busy={busy}
          onClick={() => void confirm.run()}
        >
          {confirm.label}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy}
          onClick={() => {
            setProblem(null)
            setStep('choose')
          }}
        >
          {t('groups.admin.back')}
        </button>
      </>
    )
  }

  return (
    <div className="wrap kin-sheet">
      <h2 className="h-m">{who}</h2>
      {body}
      <Problem text={problem} />
    </div>
  )
}

/** "Manage" on a member's row, for an owner or admin. */
export function ManageMember({
  group,
  member,
  onChanged,
}: {
  group: GroupPage
  member: GroupMember
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const sheet = useSheet()
  const online = useOnline()
  const who = name(member, t('kin.aRider'))
  return (
    <button
      type="button"
      className="link-btn"
      disabled={!online}
      aria-label={t('groups.admin.manageLabel', { name: who })}
      onClick={() =>
        sheet.open(<MemberSheet group={group} member={member} onChanged={onChanged} />, {
          label: who,
        })
      }
    >
      {t('groups.admin.manage')}
    </button>
  )
}

/** Invite friends: the rider's friends who aren't in the group or invited yet, each with Invite. */
function InviteSheet({
  group,
  members,
  onChanged,
}: {
  group: GroupPage
  members: GroupMember[]
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const [friends, setFriends] = useState<Kin[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    void listMyKin().then((result) => {
      if (!current) return
      if (result.ok) {
        setFriends(result.value)
        setFailed(false)
      } else setFailed(true)
    })
    return () => {
      current = false
    }
  }, [attempt])

  const there = new Set(members.map((member) => member.id))
  const shown = (friends ?? []).filter((friend) => !there.has(friend.id))

  return (
    <div className="wrap kin-sheet">
      <h2 className="h-m">{t('groups.admin.inviteTitle', { group: group.name })}</h2>
      <p className="kin-note">{t('groups.admin.inviteIntro')}</p>
      {failed ? (
        <>
          <Problem text={t('groups.errors.network')} />
          <button type="button" className="btn btn-ghost" onClick={() => setAttempt((n) => n + 1)}>
            {t('groups.retry')}
          </button>
        </>
      ) : friends === null ? (
        <p className="screen-note" aria-busy="true">
          {t('groups.loading')}
        </p>
      ) : shown.length === 0 ? (
        <p className="screen-note">{t('groups.admin.noFriendsToInvite')}</p>
      ) : (
        <ul className="kin-list__items">
          {shown.map((friend) => (
            <InviteRow key={friend.id} group={group} friend={friend} onChanged={onChanged} />
          ))}
        </ul>
      )}
    </div>
  )
}

function InviteRow({
  group,
  friend,
  onChanged,
}: {
  group: GroupPage
  friend: Kin
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const online = useOnline()
  const { busy, problem, act } = useAction()
  const [said, setSaid] = useState<string | null>(null)
  const who = friend.displayName ?? t('kin.aRider')

  async function invite() {
    const result = await act(() => inviteToGroup(group.id, friend.id))
    if (result === null) return
    setSaid(t(`groups.admin.answers.${result}` as ParseKeys, { name: who }) as string)
    if (result === 'invited') onChanged()
  }

  return (
    <RiderRow
      rider={{ id: friend.id, displayName: friend.displayName, avatarPath: friend.avatarPath }}
    >
      {said ? (
        <p className="kin-note" role="status">
          {said}
        </p>
      ) : (
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || !online}
          onClick={() => void invite()}
        >
          {t('groups.admin.invite')}
        </button>
      )}
      <Problem text={problem} />
    </RiderRow>
  )
}

export function InviteFriendsButton({
  group,
  members,
  onChanged,
}: {
  group: GroupPage
  members: GroupMember[]
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const sheet = useSheet()
  const online = useOnline()
  return (
    <button
      type="button"
      className="btn btn-ghost group-create"
      disabled={!online}
      onClick={() =>
        sheet.open(<InviteSheet group={group} members={members} onChanged={onChanged} />, {
          label: t('groups.admin.inviteTitle', { group: group.name }),
        })
      }
    >
      <Icon name="plus" />
      {t('groups.admin.inviteFriends')}
    </button>
  )
}

/**
 * Who can get in, for the owner (D71): a less open mode applies now; a more open one says first
 * that every member is told and it applies in 24 hours.
 */
function JoinModeSheet({ group, onChanged }: { group: GroupPage; onChanged: () => void }) {
  const { t } = useTranslation()
  const { close } = useSheet()
  const toast = useToast()
  const online = useOnline()
  const date = useLongDate()
  const ids = useId()
  const { busy, problem, act } = useAction()
  const [mode, setMode] = useState<JoinMode>(group.pending?.mode ?? group.joinMode)
  const rank = (value: JoinMode) => JOIN_MODES.length - 1 - JOIN_MODES.indexOf(value)
  const opening = rank(mode) > rank(group.joinMode)

  async function save() {
    const result = await act(() => setJoinMode(group.id, mode))
    if (result === null) return
    close()
    toast(
      result.result === 'pending' && result.appliesAt
        ? t('groups.admin.modePending', { date: date(result.appliesAt) })
        : t('groups.admin.modeApplied'),
    )
    onChanged()
  }

  const modes = JOIN_MODES.map((value) => ({
    value,
    label: t(`groups.modes.${value}`),
    hint: t(`groups.modeHints.${value}`),
  }))

  return (
    <div className="wrap kin-sheet">
      <h2 className="h-m">{t('groups.admin.modeTitle')}</h2>
      <ChoiceGroup
        legend={t('groups.form.mode')}
        legendHidden
        name={`${ids}-mode`}
        choices={modes}
        value={mode}
        onChange={setMode}
        disabled={busy}
        note={opening ? t('groups.admin.modeOpening') : undefined}
      />
      <Problem text={problem} />
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy || !online || mode === (group.pending?.mode ?? group.joinMode)}
        aria-busy={busy}
        onClick={() => void save()}
      >
        {t('groups.admin.modeSave')}
      </button>
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>
        {t('groups.join.cancel')}
      </button>
    </div>
  )
}

/** The owner's "Who can get in" row: the mode as it applies now, and Change. */
export function JoinModeRow({ group, onChanged }: { group: GroupPage; onChanged: () => void }) {
  const { t } = useTranslation()
  const sheet = useSheet()
  const online = useOnline()
  return (
    <div className="card kin-card group-mode">
      <span className="group-mode__text">
        <span className="eyebrow">{t('groups.form.mode')}</span>
        <b>{t(`groups.modes.${group.joinMode}`)}</b>
      </span>
      <button
        type="button"
        className="btn btn-ghost group-create"
        disabled={!online}
        onClick={() =>
          sheet.open(<JoinModeSheet group={group} onChanged={onChanged} />, {
            label: t('groups.admin.modeTitle'),
          })
        }
      >
        {t('groups.admin.modeChange')}
      </button>
    </div>
  )
}
