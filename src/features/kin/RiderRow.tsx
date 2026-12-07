import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { riderPath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { Avatar } from '../profile/Avatar'

export interface RiderRowRider {
  id: string
  handle?: string
  displayName: string | null
  avatarPath: string | null
  bikeModel?: string | null
}

interface RiderRowProps {
  rider: RiderRowRider
  /** Their full @handle, when that is how the rider found them (see riderPath). */
  via?: string
  /** A muted line under the motorcycle ("Sent 6 December"). */
  detail?: ReactNode
  /** The row's buttons, at the right (or under it on a narrow screen). */
  children?: ReactNode
}

/** One rider in a Friends list: photo, name, @handle, motorcycle; opens the rider's screen. */
export function RiderRow({ rider, via, detail, children }: RiderRowProps) {
  const { t } = useTranslation()
  const name = rider.displayName ?? t('kin.aRider')

  return (
    <li className="card kin-row">
      <Link to={riderPath(rider.id, via)} className="kin-row__who">
        <Avatar path={rider.avatarPath} />
        <span className="kin-row__text">
          <b className="kin-row__name">{name}</b>
          {rider.handle ? <span className="kin-row__handle">@{rider.handle}</span> : null}
          {rider.bikeModel ? (
            <span className="kin-row__bike">
              <Icon name="moto" />
              {rider.bikeModel}
            </span>
          ) : null}
          {detail ? <span className="kin-row__since">{detail}</span> : null}
        </span>
      </Link>
      {children ? <div className="kin-row__actions">{children}</div> : null}
    </li>
  )
}
