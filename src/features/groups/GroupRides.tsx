import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { rideNewPath, rideOutPath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { groupRideOuts, type RideOut } from '../../lib/api/rideOuts'
import { useInboxVersion, useLiveNow, useRideVersion } from '../live/liveContext'
import { RideOutCard } from '../rideOut/RideOutCard'
import '../rideOut/RideOut.css'
import './Groups.css'

/**
 * A group's rides, on its page, for its members (M7 task 10): Plan a group ride, and the upcoming
 * rides, soonest first. Only the group's members see them, and they join at once.
 */
export function GroupRides({ groupId, canPlan }: { groupId: string; canPlan: boolean }) {
  const { t } = useTranslation()
  const now = new Date(useLiveNow())
  const rides = useGroupRides(groupId)
  return (
    <section className="group-section" aria-labelledby="group-rides">
      <h2 className="eyebrow" id="group-rides">
        {t('groups.page.rides')}
      </h2>
      {canPlan ? (
        <Link to={rideNewPath({ group: groupId })} className="btn btn-primary">
          <Icon name="moto" />
          {t('groups.page.planRide')}
        </Link>
      ) : null}
      {rides === null ? null : rides.length === 0 ? (
        <p className="screen-note">{t('groups.page.noRides')}</p>
      ) : (
        <ul className="ride-list">
          {rides.map((ride) => (
            <li key={ride.id}>
              <RideOutCard ride={ride} to={rideOutPath(ride.id)} now={now} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** The group's upcoming rides, read again when a ride or the inbox changes; null until read. */
function useGroupRides(groupId: string): RideOut[] | null {
  const [rides, setRides] = useState<{ groupId: string; list: RideOut[] } | null>(null)
  const rideVersion = useRideVersion()
  const inboxVersion = useInboxVersion()
  useEffect(() => {
    let current = true
    void groupRideOuts(groupId).then((result) => {
      if (current && result.ok) setRides({ groupId, list: result.value })
    })
    return () => {
      current = false
    }
  }, [groupId, rideVersion, inboxVersion])
  return rides?.groupId === groupId ? rides.list : null
}
