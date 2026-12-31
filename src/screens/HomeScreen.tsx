import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { groupsTabPath, kinTabPath, paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { RowLink, RowList } from '../components/screen/RowLink'
import { TabScreen } from '../components/screen/TabScreen'
import { useAuth } from '../features/auth/authContext'
import { SosNudge } from '../features/sos/SosNudge'
import { BikeThumb } from '../features/garage/BikeThumb'
import { HomeBikePhoto } from '../features/garage/HomeBikePhoto'
import { serviceName, serviceWhen } from '../features/garage/serviceText'
import { unreadTotal, useConversations } from '../features/chat/useChat'
import { useHomeGarage, type HomeGarage } from '../features/garage/useGarage'
import { useGroupsOpen, useMyGroups } from '../features/groups/useGroups'
import { FirstSteps } from '../features/home/FirstSteps'
import { HomeBell } from '../features/inbox/HomeBell'
import { useKinRequests } from '../features/kin/useKinRequests'
import { PushWarning } from '../features/push/PushWarning'
import { SuspensionCard } from '../features/moderation/SuspensionCard'
import { Avatar } from '../features/profile/Avatar'
import { useMyProfile } from '../features/profile/useMyProfile'
import { useRiding } from '../features/riding/ridingContext'
import { bikeLabel } from '../lib/api/garage'
import { mySavedRouteCount } from '../lib/api/routes'
import { useKept } from '../lib/kept/useKept'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import '../components/screen/Screen.css'
import '../features/garage/Garage.css'
import './HomeScreen.css'

/**
 * Home (RK-163, DESIGN.md §4): the rider's photo, greeting and bell (RK-212), the Garage card for the main bike
 * with its service status (a new rider's two next steps under it), then Groups (once they are open to the rider, with the invitations
 * waiting), Friends (with the requests waiting, live), Chat (with groups, its unread messages),
 * Saved routes (M12 task 4, with how many), Progress and Settings.
 */
export function HomeScreen() {
  const { t } = useTranslation()
  const { status, user } = useAuth()

  if (status === 'signedIn' && user) return <RiderHome riderId={user.id} />
  return (
    <TabScreen title={t('screens.home.title')}>
      <AddBikeCard />
      <HomeRows signedIn={false} />
    </TabScreen>
  )
}

function RiderHome({ riderId }: { riderId: string }) {
  const { t } = useTranslation()
  useDocumentTitle(t('screens.home.title'))
  const { state } = useMyProfile(riderId)
  const profile = state.status === 'ready' ? state.profile : null
  const name = profile?.displayName?.split(' ')[0]
  // Between the photo, the bell and the SOS pill there is room for about eight letters, and for
  // fewer beside riding mode's larger pill. Then the greeting takes the line below.
  const below = useRiding().on || (name?.length ?? 0) > 7

  return (
    <div className="wrap inner">
      <div className={below ? 'first-row home-hello is-below' : 'first-row home-hello'}>
        <Link
          to={paths.account}
          className="home-hello__photo"
          aria-label={t('screens.home.account')}
        >
          <Avatar path={profile?.avatarPath} />
        </Link>
        <h1 className="h-l screen-title home-hello__text">
          {name ? t('screens.home.hi', { name }) : t('screens.home.hiNoName')}
        </h1>
        <HomeBell />
      </div>
      <div className="screen-stack">
        <PushWarning riderId={riderId} />
        <SuspensionCard riderId={riderId} />
        <GarageCard riderId={riderId} />
        <FirstSteps riderId={riderId} />
        <SosNudge />
        <HomeRows signedIn />
      </div>
    </div>
  )
}

function HomeRows({ signedIn }: { signedIn: boolean }) {
  const { t } = useTranslation()
  const { state } = useKinRequests(signedIn)
  const waiting = signedIn && state.status === 'ready' ? state.requests.incoming.length : 0
  return (
    <RowList>
      {signedIn ? <GroupsRow /> : null}
      <RowLink
        to={waiting > 0 ? kinTabPath('requests') : paths.kin}
        icon="users"
        label={t('kin.title')}
        badge={waiting}
        badgeLabel={t('kin.requests.badge', { count: waiting })}
      />
      {signedIn ? <ChatRowLink /> : null}
      {signedIn ? <SavedRoutesRow /> : null}
      <RowLink to={paths.progress} icon="trophy" label={t('screens.progress.title')} />
      <RowLink to={paths.settings} icon="gear" label={t('settings.title')} />
    </RowList>
  )
}

/**
 * Groups (M7 task 7): only once groups are open to the rider (the tester list until the beta,
 * and 16 or older), so the row never leads nowhere. Invitations waiting are a gold pill.
 */
function GroupsRow() {
  const { t } = useTranslation()
  const open = useGroupsOpen(true)
  const { state } = useMyGroups(open === true)
  if (!open) return null
  // Invitations and, for owners and admins, requests: what waits for an answer.
  const groups = state.status === 'ready' ? state.value : []
  const invites = groups.filter((group) => group.myStatus === 'invited').length
  const waiting = invites + groups.reduce((sum, group) => sum + (group.openRequests ?? 0), 0)
  return (
    <RowLink
      to={invites > 0 ? groupsTabPath('invites') : paths.groups}
      icon="groups"
      label={t('groups.title')}
      badge={waiting}
      badgeLabel={t('groups.homeBadge', { count: waiting })}
    />
  )
}

/**
 * Chat (M7 task 12): with groups, only once they are open to the rider. Unread messages in chats
 * the rider hasn't muted are a gold pill.
 */
function ChatRowLink() {
  const { t } = useTranslation()
  const open = useGroupsOpen(true)
  const { state } = useConversations(open === true)
  if (open !== true) return null
  const unread = state.status === 'ready' ? unreadTotal(state.value) : 0
  return (
    <RowLink
      to={paths.chat}
      icon="chat"
      label={t('chat.title')}
      badge={unread}
      badgeLabel={t('chat.homeBadge', { count: unread })}
    />
  )
}

/** Saved routes (M12 task 4, RK-045): how many are still in the library, as the row's value. */
function SavedRoutesRow() {
  const { t, i18n } = useTranslation()
  const { value: count } = useKept('saved-routes:count', 'visit', mySavedRouteCount)
  return (
    <RowLink
      to={paths.savedRoutes}
      icon="route"
      label={t('routes.savedTitle')}
      value={count ? count.toLocaleString(i18n.language) : undefined}
    />
  )
}

/** No bikes yet (or not signed in): one row that opens the Garage. */
function AddBikeCard() {
  const { t } = useTranslation()
  return (
    <Link to={paths.garage} className="card card--flush home-garage home-garage--add">
      <BikeThumb bike={{ type: null, photos: [] }} />
      <span className="home-garage__add-text">
        <b>{t('screens.home.garage.addTitle')}</b>
        <small>{t('screens.home.garage.addText')}</small>
      </span>
      <Icon name="next" />
    </Link>
  )
}

function GarageCard({ riderId }: { riderId: string }) {
  const { t } = useTranslation()
  const { state } = useHomeGarage(riderId)

  if (state.status === 'loading') {
    return (
      <div className="card card--flush home-garage home-garage--add" aria-busy="true">
        <BikeThumb bike={{ type: null, photos: [] }} />
        <span className="home-garage__add-text">
          <small>{t('garage.loading')}</small>
        </span>
      </div>
    )
  }
  // Didn't load: Home stays calm, the Garage itself says what went wrong.
  if (state.status === 'error') {
    return (
      <Link to={paths.garage} className="card card--flush home-garage home-garage--add">
        <BikeThumb bike={{ type: null, photos: [] }} />
        <span className="home-garage__add-text">
          <b>{t('garage.title')}</b>
          <small>{t('screens.home.garage.open')}</small>
        </span>
        <Icon name="next" />
      </Link>
    )
  }
  if (!state.value) return <AddBikeCard />
  return <MainBikeCard garage={state.value} />
}

function MainBikeCard({ garage }: { garage: HomeGarage }) {
  const { t, i18n } = useTranslation()
  const { bike, service } = garage
  // bike_status() puts the most urgent first.
  const next = service.items.find((row) => row.status.due !== null)
  const due = next?.status.due ?? null

  return (
    <Link to={paths.garage} className="card card--flush home-garage">
      <HomeBikePhoto bike={bike} />
      <span className="home-garage__body">
        <span className="eyebrow">{t('garage.title')}</span>
        <b className="home-garage__name">{bikeLabel(bike)}</b>
        {next && due ? (
          <>
            <span className="home-garage__status">
              <span className={`status-pill is-${due}`}>{t(`garage.service.status.${due}`)}</span>
            </span>
            <span className="home-garage__next">
              {t('screens.home.garage.next', {
                item: serviceName(next, t),
                when: serviceWhen(next.status, t, i18n.language),
              })}
            </span>
          </>
        ) : (
          <span className="home-garage__next">{t('screens.home.garage.noService')}</span>
        )}
      </span>
    </Link>
  )
}
