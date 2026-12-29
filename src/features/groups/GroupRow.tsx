import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { groupPath } from '../../app/paths'
import type { Group } from '../../lib/api/groups'
import { useLongDate } from '../kin/useLongDate'
import { groupFacts, groupInitials, pendingText } from './groupText'
import { useGroupPhoto } from './useGroupPhoto'
import '../../screens/KinScreen.css'
import './Groups.css'

/**
 * A group's round badge (D71): its photo, or its initials on night-3 without one; empty until the
 * photo has loaded. `src`: a photo just chosen, not saved yet.
 */
export function GroupBadge({
  name,
  photoPath = null,
  src = null,
  large = false,
}: {
  name: string
  photoPath?: string | null
  src?: string | null
  large?: boolean
}) {
  const stored = useGroupPhoto(src ? null : photoPath)
  const url = src ?? stored
  return (
    <span className={large ? 'group-badge group-badge--l' : 'group-badge'} aria-hidden="true">
      {url ? <img src={url} alt="" /> : url === null ? groupInitials(name) : null}
    </span>
  )
}

interface GroupRowProps {
  group: Group
  /** Find a group: also the join mode. */
  showMode?: boolean
  /** A muted line ("Ieva invited you"). */
  detail?: ReactNode
  /** For an owner or admin: requests waiting, as a gold pill. */
  requests?: number
  /** The row's buttons, under it. */
  children?: ReactNode
}

/**
 * One group in a list (DESIGN.md, Groups): badge, name, members and region, where the rider stands
 * as a quiet tag, and a change still waiting. Opens the group's page.
 */
export function GroupRow({
  group,
  showMode = false,
  detail,
  requests = 0,
  children,
}: GroupRowProps) {
  const { t } = useTranslation()
  const date = useLongDate()
  const pending = pendingText(group, t, date)
  const tag = group.closed
    ? t('groups.status.closed')
    : group.myRole === 'owner' || group.myRole === 'admin'
      ? t(`groups.roles.${group.myRole}`)
      : group.myStatus === 'requested'
        ? t('groups.status.requested')
        : group.myStatus === 'member' && showMode
          ? t('groups.status.member')
          : null

  return (
    <li className="card kin-row group-row">
      <Link to={groupPath(group.id)} className="kin-row__who">
        <GroupBadge name={group.name} photoPath={group.photoPath} />
        <span className="kin-row__text">
          <b className="kin-row__name">{group.name}</b>
          <span className="kin-row__since">{groupFacts(group, t)}</span>
          {showMode ? (
            <span className="kin-row__since">{t(`groups.modes.${group.joinMode}`)}</span>
          ) : null}
          {detail ? <span className="kin-row__since">{detail}</span> : null}
          {pending ? <span className="group-row__pending">{pending}</span> : null}
        </span>
        {tag ? <span className="group-tag">{tag}</span> : null}
        {requests > 0 ? (
          <span
            className="kin-tabs__count"
            role="img"
            aria-label={t('groups.admin.requests', { count: requests })}
          >
            {requests}
          </span>
        ) : null}
      </Link>
      {children ? <div className="kin-row__actions">{children}</div> : null}
    </li>
  )
}
