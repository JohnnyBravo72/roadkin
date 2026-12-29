import { createBrowserRouter, Navigate, type RouteObject } from 'react-router'
import { AppShell } from '../components/shell/AppShell'
import { takeAuthRedirectError } from '../features/auth/authRedirect'
import { StartGate } from '../features/auth/StartGate'
import { takeContactLinkFromAddress } from '../features/contacts/contactLink'
import { takeKinLinkFromAddress } from '../features/kin/pendingKin'
import { takeRideLinkFromAddress } from '../features/rideOut/pendingRide'
import { takeRouteLinkFromAddress } from '../features/routes/routeFiles'
import { SupportScreen } from '../screens/SupportScreen'
import { AboutScreen } from '../screens/AboutScreen'
import { AccountScreen } from '../screens/AccountScreen'

import { BikeFormScreen } from '../screens/BikeFormScreen'
import { BikeScreen } from '../screens/BikeScreen'
import { BrokenApp, BrokenScreen } from '../screens/BrokenScreen'
import { BlockedRidersScreen } from '../screens/BlockedRidersScreen'
import { ChatListScreen } from '../screens/ChatListScreen'
import { ChatRedirect } from '../screens/ChatRedirect'
import { ChatScreen } from '../screens/ChatScreen'
import { ContactNoticeScreen } from '../screens/ContactNoticeScreen'
import { ContactsScreen } from '../screens/ContactsScreen'
import { DeleteAccountScreen } from '../screens/DeleteAccountScreen'
import { GarageScreen } from '../screens/GarageScreen'
import { GroupEditScreen } from '../screens/GroupEditScreen'
import { HelpScreen } from '../screens/HelpScreen'
import { GroupFormScreen } from '../screens/GroupFormScreen'
import { GroupScreen } from '../screens/GroupScreen'
import { GroupsScreen } from '../screens/GroupsScreen'
import { HomeScreen } from '../screens/HomeScreen'
import { InboxScreen } from '../screens/InboxScreen'
import { IntroScreen } from '../screens/IntroScreen'
import { KinScreen } from '../screens/KinScreen'
import { LanguageScreen } from '../screens/LanguageScreen'
import {
  LazyAdminCategoriesScreen,
  LazyAdminCategoryScreen,
  LazyAdminPartnerPlaceScreen,
  LazyAdminPartnerScreen,
  LazyAdminQuestCheckpointScreen,
  LazyAdminQuestScreen,
  LazyAdminQuestsScreen,
  LazyAdminBadgeScreen,
  LazyAdminBadgesScreen,
  LazyAdminOfficialChallengeScreen,
  LazyAdminOfficialChallengesScreen,
  LazyAdminQuestSpotsScreen,
  LazyAdminQuestThemeScreen,
  LazyAdminPartnersScreen,
  LazyAdminRouteDrawScreen,
  LazyAdminRouteScreen,
  LazyAdminRoutesScreen,
  LazyAdminScreen,
} from '../screens/LazyAdminScreen'
import { MapScreen } from '../screens/MapScreen'
import { MedicalInfoScreen } from '../screens/MedicalInfoScreen'
import { MyQrScreen } from '../screens/MyQrScreen'
import { NotificationsScreen } from '../screens/NotificationsScreen'
import { PasswordScreen } from '../screens/PasswordScreen'
import { PitstopScreen } from '../screens/PitstopScreen'
import { PitstopPartnerScreen } from '../screens/PitstopPartnerScreen'
import { PitstopPlaceScreen } from '../screens/PitstopPlaceScreen'
import { PitstopServiceScreen } from '../screens/PitstopServiceScreen'
import { PitstopTopScreen } from '../screens/PitstopTopScreen'
import { PrivacyChoiceScreen } from '../screens/PrivacyChoiceScreen'
import { PrivacyScreen } from '../screens/PrivacyScreen'
import { ProfileScreen } from '../screens/ProfileScreen'
import { GoalsScreen } from '../screens/GoalsScreen'
import { PointsRulesScreen } from '../screens/PointsRulesScreen'
import { ProgressScreen } from '../screens/ProgressScreen'
import { QuestCardScreen } from '../screens/QuestCardScreen'
import { ChallengeFriendsScreen } from '../screens/ChallengeFriendsScreen'
import { ChallengesScreen } from '../screens/ChallengesScreen'
import { QuestDetailScreen } from '../screens/QuestDetailScreen'
import { RecordedRideScreen } from '../screens/RecordedRideScreen'
import { RecordingSettingsScreen } from '../screens/RecordingSettingsScreen'
import { RideHistoryScreen } from '../screens/RideHistoryScreen'
import { RecordScreen } from '../screens/RecordScreen'
import { CheckinScreen } from '../screens/CheckinScreen'
import { QuestListScreen } from '../screens/QuestListScreen'
import { QuestScreen } from '../screens/QuestScreen'
import { RiderLinkScreen } from '../screens/RiderLinkScreen'
import { FriendRideScreen, FriendRidesScreen } from '../screens/FriendRidesScreen'
import { RiderScreen } from '../screens/RiderScreen'
import { RideScreen } from '../screens/RideScreen'
import { RideOutEditScreen } from '../screens/RideOutEditScreen'
import { RideOutFormScreen } from '../screens/RideOutFormScreen'
import { RideOutScreen } from '../screens/RideOutScreen'
import { RouteScreen } from '../screens/RouteScreen'
import { RoutesScreen } from '../screens/RoutesScreen'
import { SavedRoutesScreen } from '../screens/SavedRoutesScreen'
import { ScanScreen } from '../screens/ScanScreen'
import { ServiceItemScreen } from '../screens/ServiceItemScreen'
import { SettingsScreen } from '../screens/SettingsScreen'
import { SignInScreen } from '../screens/SignInScreen'
import { SosFriendsScreen } from '../screens/SosFriendsScreen'
import { SosRidersScreen } from '../screens/SosRidersScreen'
import { SosSettingsScreen } from '../screens/SosSettingsScreen'
import StyleCheck from '../screens/StyleCheck'
import { RecordingTestScreen } from '../screens/RecordingTestScreen'
import { trackNavDirection, type NavDirectionState } from './navDirection'
import { movedPaths, paths } from './paths'
import type { RouteHandle } from './routeHandle'

/** Straight to another screen, replacing the address, without a slide. */
function redirectTo(to: string) {
  return <Navigate to={to} replace state={{ navDirection: 'none' } satisfies NavDirectionState} />
}

export const routes: RouteObject[] = [
  // Design reference from M0 task 2, outside the shell. Remove once real screens exist.
  { path: paths.styleCheck, element: <StyleCheck /> },
  {
    element: <AppShell />,
    errorElement: <BrokenApp />,
    children: [
      {
        // A screen that breaks leaves the shell standing: SOS, the tab bar, a recording.
        errorElement: <BrokenScreen />,
        children: [
          {
            // The start screen. Someone neither signed in nor a guest yet sees the intro on first
            // launch, then Sign in.
            index: true,
            element: (
              <StartGate>
                <HomeScreen />
              </StartGate>
            ),
          },
          { path: paths.quest, element: <QuestScreen /> },
          { path: paths.questList, element: <QuestListScreen /> },
          { path: paths.questDetail, element: <QuestDetailScreen /> },
          {
            // Nothing to tap while riding but Stop, at the bottom (D69); the SOS pill stays.
            path: paths.record,
            element: <RecordScreen />,
            handle: { tabBar: false } satisfies RouteHandle,
          },
          {
            // The camera takes the whole screen; the SOS pill stays.
            path: paths.questCheckin,
            element: <CheckinScreen />,
            handle: { tabBar: false } satisfies RouteHandle,
          },
          { path: paths.questCard, element: <QuestCardScreen /> },
          { path: paths.questChallenges, element: <ChallengesScreen /> },
          { path: paths.questChallenge, element: <ChallengeFriendsScreen /> },
          { path: paths.ride, element: <RideScreen /> },
          { path: paths.rideNew, element: <RideOutFormScreen /> },
          { path: paths.rideOut, element: <RideOutScreen /> },
          { path: paths.rideEdit, element: <RideOutEditScreen screen="edit" /> },
          { path: paths.rideMeeting, element: <RideOutEditScreen screen="meeting" /> },
          { path: paths.map, element: <MapScreen /> },
          { path: paths.pitstop, element: <PitstopScreen /> },
          { path: paths.pitstopService, element: <PitstopServiceScreen /> },
          { path: paths.pitstopPartner, element: <PitstopPartnerScreen /> },
          { path: paths.pitstopPlace, element: <PitstopPlaceScreen /> },
          { path: paths.pitstopTop, element: <PitstopTopScreen /> },
          { path: paths.routes, element: <RoutesScreen /> },
          { path: paths.savedRoutes, element: <SavedRoutesScreen /> },
          { path: paths.route, element: <RouteScreen /> },
          { path: paths.garage, element: <GarageScreen /> },
          { path: paths.garageNew, element: <BikeFormScreen /> },
          { path: paths.garageBike, element: <BikeScreen /> },
          { path: paths.garageBikeEdit, element: <BikeFormScreen /> },
          { path: paths.garageServiceNew, element: <ServiceItemScreen /> },
          { path: paths.garageService, element: <ServiceItemScreen /> },
          { path: paths.groups, element: <GroupsScreen /> },
          { path: paths.groupNew, element: <GroupFormScreen /> },
          { path: paths.group, element: <GroupScreen /> },
          { path: paths.groupEdit, element: <GroupEditScreen /> },
          { path: paths.groupChat, element: <ChatRedirect /> },
          { path: paths.kin, element: <KinScreen /> },
          { path: paths.kinQr, element: <MyQrScreen /> },
          { path: paths.kinScan, element: <ScanScreen /> },
          { path: paths.kinLink, element: <RiderLinkScreen /> },
          { path: paths.kinRider, element: <RiderScreen /> },
          { path: paths.friendRides, element: <FriendRidesScreen /> },
          { path: paths.friendRide, element: <FriendRideScreen /> },
          { path: paths.friendChat, element: <ChatRedirect /> },
          { path: paths.chat, element: <ChatListScreen /> },
          {
            // One chat: its own message field where the tab bar would be; the SOS pill stays.
            path: paths.chatConversation,
            element: <ChatScreen />,
            handle: { tabBar: false } satisfies RouteHandle,
          },
          { path: paths.inbox, element: <InboxScreen /> },
          { path: paths.progress, element: <ProgressScreen /> },
          { path: paths.goals, element: <GoalsScreen /> },
          { path: paths.pointsRules, element: <PointsRulesScreen /> },
          { path: paths.settings, element: <SettingsScreen /> },
          { path: paths.account, element: <AccountScreen /> },
          { path: paths.profile, element: <ProfileScreen /> },
          { path: paths.password, element: <PasswordScreen /> },
          { path: paths.deleteAccount, element: <DeleteAccountScreen /> },
          { path: paths.recordingSettings, element: <RecordingSettingsScreen /> },
          { path: paths.rideHistory, element: <RideHistoryScreen /> },
          { path: paths.recordedRide, element: <RecordedRideScreen /> },
          { path: paths.recordingTest, element: <RecordingTestScreen /> },
          { path: paths.privacy, element: <PrivacyScreen /> },
          {
            path: paths.privacyProfile,
            element: <PrivacyChoiceScreen setting="profileVisibility" />,
          },
          {
            path: paths.privacyQuests,
            element: <PrivacyChoiceScreen setting="questProgressVisibility" />,
          },
          { path: paths.privacyFind, element: <PrivacyChoiceScreen setting="findableBy" /> },
          { path: paths.privacyRides, element: <PrivacyChoiceScreen setting="ridesVisibility" /> },
          { path: paths.privacyBikes, element: <PrivacyChoiceScreen setting="bikesVisibility" /> },
          { path: paths.privacyBlocked, element: <BlockedRidersScreen /> },
          { path: paths.sos, element: <SosSettingsScreen /> },
          { path: paths.sosContacts, element: <ContactsScreen /> },
          { path: paths.sosFriends, element: <SosFriendsScreen /> },
          { path: paths.sosAlertedBy, element: <SosRidersScreen /> },
          { path: paths.help, element: <HelpScreen /> },
          { path: paths.sosMedical, element: <MedicalInfoScreen /> },
          { path: paths.notifications, element: <NotificationsScreen /> },
          { path: paths.language, element: <LanguageScreen /> },
          { path: paths.support, element: <SupportScreen /> },
          { path: paths.about, element: <AboutScreen /> },
          {
            path: paths.admin,
            element: <LazyAdminScreen />,
          },
          { path: paths.adminPartners, element: <LazyAdminPartnersScreen /> },
          { path: paths.adminPartner, element: <LazyAdminPartnerScreen /> },
          { path: paths.adminPartnerPlace, element: <LazyAdminPartnerPlaceScreen /> },
          { path: paths.adminCategories, element: <LazyAdminCategoriesScreen /> },
          { path: paths.adminCategory, element: <LazyAdminCategoryScreen /> },
          { path: paths.adminQuests, element: <LazyAdminQuestsScreen /> },
          { path: paths.adminQuest, element: <LazyAdminQuestScreen /> },
          { path: paths.adminQuestTheme, element: <LazyAdminQuestThemeScreen /> },
          { path: paths.adminQuestCheckpoint, element: <LazyAdminQuestCheckpointScreen /> },
          { path: paths.adminQuestSpots, element: <LazyAdminQuestSpotsScreen /> },
          { path: paths.adminBadges, element: <LazyAdminBadgesScreen /> },
          { path: paths.adminBadge, element: <LazyAdminBadgeScreen /> },
          { path: paths.adminOfficial, element: <LazyAdminOfficialChallengesScreen /> },
          { path: paths.adminOfficialChallenge, element: <LazyAdminOfficialChallengeScreen /> },
          { path: paths.adminRoutes, element: <LazyAdminRoutesScreen /> },
          { path: paths.adminRoute, element: <LazyAdminRouteScreen /> },
          { path: paths.adminRouteDraw, element: <LazyAdminRouteDrawScreen /> },
          {
            path: paths.intro,
            element: <IntroScreen />,
            handle: { chrome: false } satisfies RouteHandle,
          },
          {
            path: paths.signIn,
            element: <SignInScreen />,
            handle: { chrome: false } satisfies RouteHandle,
          },
          {
            path: paths.contact,
            element: <ContactNoticeScreen />,
            handle: { chrome: false } satisfies RouteHandle,
          },
          // Screens that moved or went in M3: bookmarks, history and outside links still land.
          ...Object.entries(movedPaths).map(([from, to]) => ({
            path: from,
            element: redirectTo(to),
          })),
          // Unknown addresses go Home, like the prototype (no slide: it's where the app starts).
          { path: '*', element: redirectTo(paths.home) },
        ],
      },
    ],
  },
]

export function createAppRouter() {
  // An emergency contact's link (/#contact=<token>) becomes its page, and the token leaves the address.
  takeContactLinkFromAddress(import.meta.env.BASE_URL)
  // A Friends link (/#kin=<code> or /#rider=<token>) is kept for later and leaves the address.
  takeKinLinkFromAddress()
  // A ride-out link (/?ride=<id>) becomes the ride's page, and is kept for after Sign in.
  takeRideLinkFromAddress(import.meta.env.BASE_URL)
  // A route link (/?route=<id>) becomes the route's page (open signed out too).
  takeRouteLinkFromAddress(import.meta.env.BASE_URL)
  // Supabase's report of a failed Google return becomes Sign in before anything reads it.
  takeAuthRedirectError()
  // BASE_URL is '/' locally and the repository path on GitHub Pages (set in M0 task 6).
  const router = createBrowserRouter(routes, { basename: import.meta.env.BASE_URL })
  trackNavDirection(router)
  return router
}
