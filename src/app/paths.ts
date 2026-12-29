/**
 * Every screen's address, relative to the app's base path. Keys keep the code name "Kin" for
 * Friends (CLAUDE.md); the addresses are what riders see.
 */
export const paths = {
  // The five tabs
  home: '/',
  quest: '/quest',
  /** Quest › Thematic or Partners (M9 task 4), and one quest's page. */
  questList: '/quest/:kind',
  questDetail: '/quests/:questId',
  /** Checking in at one of a quest's checkpoints (M10 task 2). */
  questCheckin: '/quests/:questId/checkin/:checkpointId',
  /** A completed quest's card (M10 task 4). */
  questCard: '/quests/:questId/card',
  /** Quest › Challenges, and challenging friends to one quest (M11 task 2). */
  questChallenges: '/quest/challenges',
  questChallenge: '/quests/:questId/challenge',
  ride: '/ride',
  map: '/map',
  pitstop: '/pitstop',
  /** Pitstop › a Services category, a partner's page, an OpenStreetMap place's page (M12 task 2). */
  pitstopService: '/pitstop/services/:category',
  pitstopPartner: '/pitstop/partners/:partnerId',
  pitstopPlace: '/pitstop/places/:kind/:placeId',
  /** Pitstop › Top › Routes, Bikers or Quests (M12 task 2, part 2; Routes from task 4). */
  pitstopTop: '/pitstop/top/:list',
  /** The route library (M12 task 4): the list, the rider's saved routes, and one route's page; also
   * where a shared link (/roadkin/?route=<id>) opens. */
  routes: '/routes',
  savedRoutes: '/routes/saved',
  route: '/routes/:routeId',
  // From Ride
  rideNew: '/ride/new',
  /** The ride being recorded (M8 task 3). */
  record: '/ride/record',
  /** Your rides, the recorded ones, and one of them (part 2). */
  rideHistory: '/ride/history',
  recordedRide: '/ride/history/:rideId',
  /** One ride-out; also where a shared link (/roadkin/?ride=<id>) opens. */
  rideOut: '/ride/:rideId',
  /** The leader edits their ride (M5 task 4). */
  rideEdit: '/ride/:rideId/edit',
  /** The leader moves the meeting point (M5 task 4). */
  rideMeeting: '/ride/:rideId/meeting',
  // From Home
  garage: '/garage',
  garageNew: '/garage/new',
  garageBike: '/garage/:bikeId',
  garageBikeEdit: '/garage/:bikeId/edit',
  garageServiceNew: '/garage/:bikeId/service/new',
  garageService: '/garage/:bikeId/service/:itemId',
  /** Home › Groups (M7 task 7): My groups, Invitations, Find. */
  groups: '/groups',
  groupNew: '/groups/new',
  /** One group's page. */
  group: '/groups/:groupId',
  /** Its owner changes the name, about and photo (task 9). */
  groupEdit: '/groups/:groupId/edit',
  /** Its chat, found by the group: where a moderator's notice about a message opens (task 12). */
  groupChat: '/groups/:groupId/chat',
  kin: '/friends',
  kinQr: '/friends/qr',
  kinScan: '/friends/scan',
  /** Where an opened personal link (/#rider=…) waits and is answered. */
  kinLink: '/friends/link',
  kinRider: '/friends/:riderId',
  /** The rides a friend lets their friends see, and one of them (M8 task 5). */
  friendRides: '/friends/:riderId/rides',
  friendRide: '/friends/:riderId/rides/:rideId',
  /** The chat with a friend, found by the friend: where a moderator's notice opens (task 13). */
  friendChat: '/friends/:riderId/chat',
  /** Home › Chat (M7 task 12): the rider's chats, and one chat. */
  chat: '/chat',
  chatConversation: '/chat/:conversationId',
  /** Behind Home's bell (RK-212). */
  inbox: '/inbox',
  progress: '/progress',
  /** Edit goals: the rings' (M8 task 6). */
  goals: '/progress/goals',
  /** How points work (M10 task 3, D27). */
  pointsRules: '/progress/points',
  settings: '/settings',
  // Settings
  account: '/settings/account',
  profile: '/settings/profile',
  password: '/settings/password',
  deleteAccount: '/settings/delete-account',
  privacy: '/settings/privacy',
  privacyProfile: '/settings/privacy/profile',
  privacyQuests: '/settings/privacy/quests',
  privacyFind: '/settings/privacy/find',
  privacyBikes: '/settings/privacy/bikes',
  privacyRides: '/settings/privacy/rides',
  privacyBlocked: '/settings/privacy/blocked',
  sos: '/settings/sos',
  sosContacts: '/settings/sos/contacts',
  /** Who receives my SOS: the friends the rider picked (M6 task 6). */
  sosFriends: '/settings/sos/friends',
  /** The riders who picked this one for their SOS, with a way to say no. */
  sosAlertedBy: '/settings/sos/alerted-by',
  /** An SOS: what its sender and the friends it reached see. */
  help: '/help/:sosId',
  sosMedical: '/settings/sos/medical',
  notifications: '/settings/notifications',
  /** Settings › Ride and recording (RK-213). */
  recordingSettings: '/settings/recording',
  language: '/settings/language',
  /** Settings › Help and support (M13 task 4); /help/<id> is a friend's SOS. */
  support: '/settings/help',
  about: '/settings/about',
  // The December recording test (M8 task 1): five taps on the version in About.
  recordingTest: '/settings/about/recording-test',
  /** For staff (RK-190). Leads Home for everyone else. */
  admin: '/admin',
  /** Admin › Partners (M9 task 1): the list, and one partner (or 'new'). */
  adminPartners: '/admin/partners',
  adminPartner: '/admin/partners/:partnerId',
  adminPartnerPlace: '/admin/partners/:partnerId/places/:placeId',
  /** Admin › Pitstop categories (D86): the list, and one (or 'new'). */
  adminCategories: '/admin/categories',
  adminCategory: '/admin/categories/:slug',
  /** Admin › Quests (M9 task 3): themes and quests; one quest or theme (or 'new'). */
  adminQuests: '/admin/quests',
  adminQuest: '/admin/quests/:questId',
  adminQuestTheme: '/admin/quests/themes/:themeId',
  adminQuestCheckpoint: '/admin/quests/:questId/checkpoints/:checkpointId',
  /** All of a draft's checkpoints on one map (27 Dec 2026). */
  adminQuestSpots: '/admin/quests/:questId/map',
  /** Admin › Badges (M11 task 1): the catalogue; one badge (or 'new'). */
  adminBadges: '/admin/badges',
  adminBadge: '/admin/badges/:badgeId',
  /** Admin › Challenges (M11 task 3): official and monthly challenges; one (or 'new'). */
  adminOfficial: '/admin/challenges',
  adminOfficialChallenge: '/admin/challenges/:challengeId',
  /** Admin › Routes (M12 task 3): the route library; one route (or 'new'). */
  adminRoutes: '/admin/routes',
  adminRoute: '/admin/routes/:routeId',
  /** Its line drawn by marking points (D89). */
  adminRouteDraw: '/admin/routes/:routeId/map',
  // Before the app
  intro: '/welcome',
  signIn: '/sign-in',
  /** Behind an emergency contact's link: for someone without an account (D76). */
  contact: '/contact',
  styleCheck: '/style-check',
} as const

/** Home › Friends' sections (M3.3a): My friends (no parameter), Requests, Find. */
export type KinTab = 'friends' | 'requests' | 'find'

export function kinTabPath(tab: KinTab): string {
  return tab === 'friends' ? paths.kin : `${paths.kin}?tab=${tab}`
}

/** Home › Groups' sections (M7 task 7): My groups (no parameter), Invitations, Find. */
export type GroupsTab = 'mine' | 'invites' | 'find'

export function groupsTabPath(tab: GroupsTab): string {
  return tab === 'mine' ? paths.groups : `${paths.groups}?tab=${tab}`
}

/** One group's page. */
export function groupPath(groupId: string): string {
  return paths.group.replace(':groupId', encodeURIComponent(groupId))
}

/** One chat (M7 task 12). */
export function chatPath(conversationId: string): string {
  return paths.chatConversation.replace(':conversationId', encodeURIComponent(conversationId))
}

/** A group's chat, by the group: goes on to the chat itself. */
export function groupChatPath(groupId: string): string {
  return paths.groupChat.replace(':groupId', encodeURIComponent(groupId))
}

/** The chat with a friend, by the friend: goes on to the chat itself. */
export function friendChatPath(riderId: string): string {
  return paths.friendChat.replace(':riderId', encodeURIComponent(riderId))
}

/** An SOS, for its sender or a friend it reached (M6 task 6). */
export function helpPath(sosId: string): string {
  return paths.help.replace(':sosId', encodeURIComponent(sosId))
}

/** Where its owner edits the group. */
export function groupEditPath(groupId: string): string {
  return paths.groupEdit.replace(':groupId', encodeURIComponent(groupId))
}

/**
 * The ride-out form (M5 task 2): short by default, a long ride, or "Ride again" from one of the
 * rider's past rides (RK-135).
 */
export function rideNewPath(
  options: { kind?: 'short' | 'long'; again?: string; group?: string } = {},
): string {
  const params = new URLSearchParams()
  if (options.kind === 'long') params.set('kind', 'long')
  if (options.again) params.set('again', options.again)
  // A group ride (task 10): only the group's members see it.
  if (options.group) params.set('group', options.group)
  const query = params.toString()
  return query ? `${paths.rideNew}?${query}` : paths.rideNew
}

/** One library route's page (M12 task 4). */
export function routePath(routeId: string): string {
  return paths.route.replace(':routeId', encodeURIComponent(routeId))
}

/** One ride-out's page. */
export function rideOutPath(rideId: string): string {
  return paths.rideOut.replace(':rideId', encodeURIComponent(rideId))
}

/** One of the rider's recorded rides. */
export function recordedRidePath(rideId: string): string {
  return paths.recordedRide.replace(':rideId', encodeURIComponent(rideId))
}

/** A friend's rides, or one of them. */
export function friendRidesPath(riderId: string, rideId?: string): string {
  const rider = encodeURIComponent(riderId)
  return rideId
    ? paths.friendRide.replace(':riderId', rider).replace(':rideId', encodeURIComponent(rideId))
    : paths.friendRides.replace(':riderId', rider)
}

/** The leader's edit form for their ride. */
export function rideEditPath(rideId: string): string {
  return paths.rideEdit.replace(':rideId', encodeURIComponent(rideId))
}

/** Where the leader moves their ride's meeting point. */
export function rideMeetingPath(rideId: string): string {
  return paths.rideMeeting.replace(':rideId', encodeURIComponent(rideId))
}

/** One of the rider's bikes in the Garage, or its edit form. */
export function bikePath(bikeId: string, edit = false): string {
  const path = paths.garageBike.replace(':bikeId', encodeURIComponent(bikeId))
  return edit ? `${path}/edit` : path
}

/** A bike's service item form: a new item, or the one to edit. */
export function servicePath(bikeId: string, itemId?: string): string {
  const bike = encodeURIComponent(bikeId)
  return itemId
    ? paths.garageService.replace(':bikeId', bike).replace(':itemId', encodeURIComponent(itemId))
    : paths.garageServiceNew.replace(':bikeId', bike)
}

/** A rider's screen. `via`: their full @handle, when that is how the rider found them. */
export function riderPath(riderId: string, via?: string): string {
  const path = paths.kinRider.replace(':riderId', encodeURIComponent(riderId))
  return via ? `${path}?via=${encodeURIComponent(via)}` : path
}

/**
 * Addresses of screens that moved or went (M3), still reachable from bookmarks, history entries
 * and links outside the app. Keep each for at least one release.
 */
export const movedPaths: Readonly<Record<string, string>> = {
  '/apex': paths.pitstop,
  '/ride-out': paths.ride,
  '/adventure': paths.ride,
  '/weather': paths.home,
  '/garage/kin': paths.kin,
  '/garage/profile': paths.profile,
  '/garage/delete-account': paths.deleteAccount,
}

/** One partner in the admin area, or 'new' for a new one. */
export function adminPartnerPath(partnerId: string): string {
  return paths.adminPartner.replace(':partnerId', encodeURIComponent(partnerId))
}

/** One of a partner's places in the admin area, or 'new'. */
export function adminPartnerPlacePath(partnerId: string, placeId: string): string {
  return paths.adminPartnerPlace
    .replace(':partnerId', encodeURIComponent(partnerId))
    .replace(':placeId', encodeURIComponent(placeId))
}

/** One Pitstop category in the admin area, or 'new'. */
export function adminCategoryPath(slug: string): string {
  return paths.adminCategory.replace(':slug', encodeURIComponent(slug))
}

/** One quest in the admin area, or 'new'. */
export function adminQuestPath(questId: string): string {
  return paths.adminQuest.replace(':questId', encodeURIComponent(questId))
}

/** A draft quest's checkpoints on one map. */
export function adminQuestSpotsPath(questId: string): string {
  return paths.adminQuestSpots.replace(':questId', encodeURIComponent(questId))
}

/** One official challenge in the admin area, or 'new'. */
export function adminOfficialChallengePath(challengeId: string): string {
  return paths.adminOfficialChallenge.replace(':challengeId', encodeURIComponent(challengeId))
}

/** One badge in the admin area, or 'new'. */
export function adminBadgePath(badgeId: string): string {
  return paths.adminBadge.replace(':badgeId', encodeURIComponent(badgeId))
}

/** Drawing a library route's line on the map. */
export function adminRouteDrawPath(routeId: string): string {
  return paths.adminRouteDraw.replace(':routeId', encodeURIComponent(routeId))
}

/** One library route in the admin area, or 'new'. */
export function adminRoutePath(routeId: string): string {
  return paths.adminRoute.replace(':routeId', encodeURIComponent(routeId))
}

/** One quest theme in the admin area, or 'new'. */
export function adminQuestThemePath(themeId: string): string {
  return paths.adminQuestTheme.replace(':themeId', encodeURIComponent(themeId))
}

/** One of a quest's checkpoints in the admin area, or 'new'. */
export function adminQuestCheckpointPath(questId: string, checkpointId: string): string {
  return paths.adminQuestCheckpoint
    .replace(':questId', encodeURIComponent(questId))
    .replace(':checkpointId', encodeURIComponent(checkpointId))
}

/** Quest › Thematic or Partners. */
export function questListPath(kind: 'thematic' | 'partners'): string {
  return paths.questList.replace(':kind', kind)
}

/** Pitstop › Top › one list. */
export function topPath(list: 'routes' | 'quests' | 'bikers'): string {
  return paths.pitstopTop.replace(':list', list)
}

export function pitstopServicePath(category: string): string {
  return paths.pitstopService.replace(':category', encodeURIComponent(category))
}

export function partnerPath(partnerId: string): string {
  return paths.pitstopPartner.replace(':partnerId', encodeURIComponent(partnerId))
}

export function placePath(kind: string, placeId: string): string {
  return paths.pitstopPlace
    .replace(':kind', encodeURIComponent(kind))
    .replace(':placeId', encodeURIComponent(placeId))
}

export function questPath(questId: string): string {
  return paths.questDetail.replace(':questId', encodeURIComponent(questId))
}

/** A completed quest's card. */
export function questChallengePath(questId: string): string {
  return paths.questChallenge.replace(':questId', encodeURIComponent(questId))
}

export function questCardPath(questId: string): string {
  return paths.questCard.replace(':questId', encodeURIComponent(questId))
}

/** Checking in at a quest's checkpoint. */
export function questCheckinPath(questId: string, checkpointId: string): string {
  return paths.questCheckin
    .replace(':questId', encodeURIComponent(questId))
    .replace(':checkpointId', encodeURIComponent(checkpointId))
}
