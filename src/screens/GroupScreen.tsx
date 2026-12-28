import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { groupEditPath, paths } from '../app/paths'
import { BackButton } from '../components/BackButton'
import { Icon } from '../components/icons/Icon'
import { useSheet } from '../components/sheet/sheetContext'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { GroupChatButton } from '../features/chat/GroupChatButton'
import {
  GroupInvited,
  GroupRequests,
  InviteFriendsButton,
  JoinModeRow,
  ManageMember,
} from '../features/groups/GroupAdmin'
import { GroupResetCard } from '../features/groups/GroupResetCard'
import { GroupRides } from '../features/groups/GroupRides'
import { GroupBadge } from '../features/groups/GroupRow'
import { GroupsFailed, GroupsLoading } from '../features/groups/GroupsPanels'
import { LeaveSheet } from '../features/groups/GroupSheets'
import { useJoinSheet } from '../features/groups/useJoinSheet'
import {
  groupFacts,
  joinWayOf,
  mayInvite,
  mayManage,
  pendingText,
} from '../features/groups/groupText'
import { useGroupMembers, useGroupPage, type Loaded } from '../features/groups/useGroups'
import { RiderRow } from '../features/kin/RiderRow'
import { useLongDate } from '../features/kin/useLongDate'
import { Avatar } from '../features/profile/Avatar'
import { ReportButton } from '../features/report/ReportSheet'
import { answerGroupInvite, reportGroup, type GroupMember, type GroupPage } from '../lib/api/groups'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useOnline } from '../pwa/useOnline'
import '../components/screen/Screen.css'
import './KinScreen.css'
import '../features/groups/Groups.css'

/**
 * One group (/groups/<id>, M7 task 7, RK-204, RK-224; DESIGN.md, Groups): its name and what it is
 * about; joining, asking or the invite; for members, a change still waiting with Leave, and who is
 * in it; Leave group and Report group, quiet, at the end. Chat (task 12), group rides (task 10)
 * and, for owners and admins, requests and settings (task 8) are there for members. Nothing here shows whether a
 * request was declined or the rider banned: it just looks open (D71).
 */
export function GroupScreen() {
  const { t } = useTranslation()
  const { status, user } = useAuth()
  const { groupId = '' } = useParams()

  return (
    <div className="wrap inner">
      <div className="first-row backbar">
        <BackButton fallback={paths.groups} />
      </div>
      {status === 'signedIn' && user ? (
        <GroupView groupId={groupId} riderId={user.id} />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('groups.signInFirst')} />
      ) : null}
    </div>
  )
}

function GroupView({ groupId, riderId }: { groupId: string; riderId: string }) {
  const { t } = useTranslation()
  const { state, reload } = useGroupPage(groupId)
  const group = state.status === 'ready' ? state.value : null
  useDocumentTitle(
    group?.name ??
      (state.status === 'ready' ? t('groups.page.unavailable') : t('groups.page.title')),
  )

  if (state.status === 'loading') return <GroupsLoading />
  if (state.status === 'error') return <GroupsFailed error={state.error} onRetry={reload} />
  if (!group) return <Unavailable />
  return <GroupBody group={group} riderId={riderId} reload={reload} />
}

/**
 * The page itself. Its member list is read once and serves the requests card, the members, the
 * invites and Invite friends; any change reads both again.
 */
function GroupBody({
  group,
  riderId,
  reload,
}: {
  group: GroupPage
  riderId: string
  reload: () => void
}) {
  const { t } = useTranslation()
  const member = group.myStatus === 'member'
  const admin = member && (group.myRole === 'owner' || group.myRole === 'admin')
  const members = useGroupMembers(group.id, member)
  const list = members.state.status === 'ready' ? members.state.value : []
  const changed = () => {
    reload()
    members.reload()
  }
  return (
    <div className="screen-stack">
      <header className="group-head">
        <GroupBadge name={group.name} photoPath={group.photoPath} large />
        <span className="group-head__text">
          <h1 className="h-l">{group.name}</h1>
          <span className="group-head__facts">{groupFacts(group, t)}</span>
        </span>
      </header>
      <div className="fact-chips">
        <span className="fact-chip">{t(`groups.modes.${group.joinMode}`)}</span>
        {group.myRole === 'owner' || group.myRole === 'admin' ? (
          <span className="fact-chip">{t(`groups.page.youAre.${group.myRole}`)}</span>
        ) : null}
      </div>
      {group.description ? <p className="group-about">{group.description}</p> : null}
      {group.closed ? (
        <p className="form-msg" role="status">
          <Icon name="info" />
          {group.closedReason
            ? t('groups.page.closed', { reason: group.closedReason })
            : t('groups.page.closedNoReason')}
        </p>
      ) : null}
      <Standing group={group} onChanged={reload} />
      {admin ? <GroupRequests group={group} members={list} onChanged={changed} /> : null}
      {member && group.pending ? <Opening group={group} onLeft={reload} /> : null}
      {group.myRole === 'owner' ? <GroupResetCard groupId={group.id} /> : null}
      {group.myRole === 'owner' && !group.closed ? (
        <>
          <Link to={groupEditPath(group.id)} className="btn btn-ghost group-create">
            <Icon name="post" />
            {t('groups.edit.open')}
          </Link>
          <JoinModeRow group={group} onChanged={changed} />
        </>
      ) : null}
      {member ? <GroupChatButton groupId={group.id} /> : null}
      {member ? <GroupRides groupId={group.id} canPlan={!group.closed} /> : null}
      {member ? (
        <Members
          group={group}
          riderId={riderId}
          state={members.state}
          reload={members.reload}
          onChanged={changed}
        />
      ) : null}
      {admin ? <GroupInvited group={group} members={list} onChanged={changed} /> : null}
      {mayInvite(group) && members.state.status === 'ready' ? (
        <InviteFriendsButton group={group} members={list} onChanged={changed} />
      ) : null}
      <Actions group={group} onChanged={reload} />
    </div>
  )
}

/** Where the rider stands, for a rider who isn't a member: join, ask, the invite, the request. */
function Standing({ group, onChanged }: { group: GroupPage; onChanged: () => void }) {
  const { t } = useTranslation()
  const date = useLongDate()
  const navigate = useNavigate()
  const toast = useToast()
  const online = useOnline()
  const openJoin = useJoinSheet()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const way = joinWayOf(group)
  const pending = pendingText(group, t, date)

  async function decline() {
    setBusy(true)
    setProblem(null)
    const result = await answerGroupInvite(group.id, false)
    setBusy(false)
    if (!result.ok) return setProblem(t(`groups.errors.${result.error}`))
    if (result.value.answer === 'declined') toast(t('groups.invites.declined'))
    void navigate(paths.groups, { replace: true })
  }

  if (group.myStatus === 'member') return null
  if (group.myStatus === 'requested') {
    return (
      <p className="screen-note">
        <Icon name="send" /> {t('groups.page.requested')}
      </p>
    )
  }
  if (group.askAgainAt && way !== 'accept') {
    return (
      <p className="screen-note">{t('groups.page.askAgainOn', { date: date(group.askAgainAt) })}</p>
    )
  }
  if (!way) return null

  return (
    <div className="card kin-card">
      {way === 'accept' ? <p className="kin-accept__why">{t('groups.page.invited')}</p> : null}
      {pending ? <p className="group-pending">{pending}</p> : null}
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy || !online}
        onClick={() => openJoin(group, way, onChanged)}
      >
        {t(`groups.page.${way}`)}
      </button>
      {way === 'accept' ? (
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || !online}
          aria-busy={busy}
          onClick={() => void decline()}
        >
          {t('groups.invites.decline')}
        </button>
      ) : null}
      {problem ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {problem}
        </p>
      ) : null}
    </div>
  )
}

/** A more open mode on its way (D71): when, and that members may leave before. */
function Opening({ group, onLeft }: { group: GroupPage; onLeft: () => void }) {
  const { t } = useTranslation()
  const date = useLongDate()
  const openLeave = useLeaveSheet()
  const owner = group.myRole === 'owner'
  return (
    <div className="card kin-card group-opening" role="status">
      <p className="group-pending">{pendingText(group, t, date)}</p>
      <p className="kin-note">
        {owner ? t('groups.page.openingOwner') : t('groups.page.openingNote')}
      </p>
      {owner ? null : (
        <button
          type="button"
          className="btn btn-ghost group-create"
          onClick={() => openLeave(group, onLeft)}
        >
          {t('groups.page.leave')}
        </button>
      )}
    </div>
  )
}

function Members({
  group,
  riderId,
  state,
  reload,
  onChanged,
}: {
  group: GroupPage
  riderId: string
  state: Loaded<GroupMember[]>
  reload: () => void
  onChanged: () => void
}) {
  const { t } = useTranslation()
  return (
    <section className="group-section" aria-labelledby="group-members">
      <h2 className="h-m" id="group-members">
        {t('groups.page.members')}
      </h2>
      {state.status === 'loading' ? (
        <GroupsLoading />
      ) : state.status === 'error' ? (
        <GroupsFailed error={state.error} onRetry={reload} />
      ) : (
        <ul className="kin-list__items">
          {state.value
            .filter((member) => member.status === 'member')
            .map((member) => (
              <MemberRow key={member.id} member={member} own={member.id === riderId}>
                {mayManage(group, member, riderId) ? (
                  <ManageMember group={group} member={member} onChanged={onChanged} />
                ) : null}
              </MemberRow>
            ))}
        </ul>
      )}
    </section>
  )
}

function MemberRow({
  member,
  own,
  children,
}: {
  member: GroupMember
  own: boolean
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const role = member.role === 'member' ? null : t(`groups.roles.${member.role}`)
  if (own) {
    return (
      <li className="card kin-row">
        <span className="kin-row__who">
          <Avatar path={member.avatarPath} />
          <span className="kin-row__text">
            <b className="kin-row__name">{member.displayName ?? t('kin.aRider')}</b>
            <span className="kin-row__since">
              {role ? `${t('groups.page.you')} · ${role}` : t('groups.page.you')}
            </span>
          </span>
        </span>
      </li>
    )
  }
  return (
    <RiderRow
      rider={{
        id: member.id,
        handle: member.handle ?? undefined,
        displayName: member.displayName,
        avatarPath: member.avatarPath,
      }}
      detail={role ?? undefined}
    >
      {children}
    </RiderRow>
  )
}

/** Leave group (or Withdraw request) and Report group: quiet text buttons at the end. */
function Actions({ group, onChanged }: { group: GroupPage; onChanged: () => void }) {
  const { t } = useTranslation()
  const online = useOnline()
  const openLeave = useLeaveSheet()
  const leaves = group.myStatus === 'member' || group.myStatus === 'requested'
  return (
    <div className="group-actions">
      {leaves ? (
        <button
          type="button"
          className="link-btn"
          disabled={!online}
          onClick={() => openLeave(group, onChanged)}
        >
          {group.myStatus === 'member' ? t('groups.page.leave') : t('groups.page.withdraw')}
        </button>
      ) : null}
      {group.myRole !== 'owner' ? (
        <ReportButton
          label={t('report.group')}
          parts={(['name', 'description', 'photo'] as const)
            .filter((part) => part !== 'description' || group.description)
            .filter((part) => part !== 'photo' || group.photoPath)
            .map((value) => ({ value, label: t(`report.parts.${value}`) }))}
          send={(reason, note, part) =>
            reportGroup(group.id, reason, note, part as 'name' | 'description' | 'photo' | null)
          }
        />
      ) : null}
    </div>
  )
}

/**
 * Opens the leave sheet. Having left a group, the rider goes back to their groups: an invite-only
 * group can't be opened any more. A request taken back stays on the page, which says when they
 * may ask again.
 */
function useLeaveSheet() {
  const sheet = useSheet()
  const navigate = useNavigate()
  const { t } = useTranslation()
  return (group: GroupPage, onChanged: () => void) =>
    sheet.open(
      <LeaveSheet
        group={group}
        onLeft={() => void navigate(paths.groups, { replace: true })}
        onDone={onChanged}
      />,
      {
        label:
          group.myStatus === 'requested'
            ? t('groups.leave.withdrawTitle')
            : t('groups.leave.title', { group: group.name }),
      },
    )
}

function Unavailable() {
  const { t } = useTranslation()
  return (
    <div className="screen-stack">
      <h1 className="h-l">{t('groups.page.unavailable')}</h1>
      <p className="screen-note">{t('groups.page.unavailableText')}</p>
      <Link to={paths.groups} className="btn btn-ghost">
        {t('groups.page.toGroups')}
      </Link>
    </div>
  )
}
