import { describe, expect, it } from 'vitest'
import en from '../../../src/i18n/en.json'
import lv from '../../../src/i18n/lv.json'
import ru from '../../../src/i18n/ru.json'
import {
  A_RIDER,
  chatMessage,
  LINES,
  pushMessage,
  summaryMessage,
  type ChatRow,
  type PushRow,
} from './text.ts'

const KEYS = {
  friend_request: 'friendRequest',
  friend_accepted: 'friendAccepted',
  ride_request: 'rideRequest',
  ride_accepted: 'rideAccepted',
  ride_plan_changed: 'ridePlanChanged',
  ride_cancelled: 'rideCancelled',
  ride_removed: 'rideRemoved',
  contact_opted_out: 'contactOptedOut',
  account_suspended: 'accountSuspended',
  suspension_lifted: 'suspensionLifted',
  suspension_kept: 'suspensionKept',
  staff_report_new: 'staffReportNew',
  staff_review_asked: 'staffReviewAsked',
  group_opening: 'groupOpening',
  group_invite: 'groupInvite',
  group_request: 'groupRequest',
  group_joined: 'groupJoined',
  group_ride: 'groupRide',
  group_reset: 'groupReset',
  group_reset_kept: 'groupResetKept',
  group_reset_restored: 'groupResetRestored',
  report_actioned: 'reportActioned',
  report_dismissed: 'reportDismissed',
  message_removed: 'messageRemoved',
  message_removed_kept: 'messageRemovedKept',
  message_restored: 'messageRestored',
  direct_message_removed: 'directMessageRemoved',
  direct_message_removed_kept: 'directMessageRemovedKept',
  direct_message_restored: 'directMessageRestored',
  sos_urgent: 'sosUrgent',
  sos_help: 'sosHelp',
  sos_answer: 'sosAnswer',
  sos_ok: 'sosOk',
  sos_expired: 'sosExpired',
  safety_friend_added: 'safetyFriendAdded',
  safety_friend_opted_out: 'safetyFriendOptedOut',
  service_due: 'serviceDue',
  checkin_approved: 'checkinApproved',
  checkin_rejected: 'checkinRejected',
  challenge_invite: 'challengeInvite',
} as const

const row = (extra: Partial<PushRow>): PushRow => ({
  endpoint: 'https://fcm.googleapis.com/fcm/send/x',
  p256dh: '',
  auth: '',
  language: 'en',
  kind: 'friend_request',
  display_name: 'Anna',
  rider_id: 'a1',
  ride_out_id: null,
  destination_name: null,
  group_id: null,
  ...extra,
})

describe('the text of a push', () => {
  it.each([
    ['en', en],
    ['lv', lv],
    ['ru', ru],
  ])('is the inbox line (%s)', (language, texts) => {
    expect(Object.keys(LINES[language]).sort()).toEqual(Object.keys(KEYS).sort())
    for (const [kind, key] of Object.entries(KEYS)) {
      expect(LINES[language][kind]('{{name}}', '{{destination}}')).toBe(texts.inbox[key])
    }
    expect(A_RIDER[language]).toBe(texts.kin.aRider)
  })

  it('opens what it is about; a ride the rider was taken off opens the inbox', () => {
    expect(pushMessage(row({}))?.path).toBe('friends?tab=requests')
    expect(pushMessage(row({ kind: 'friend_accepted' }))?.path).toBe('friends/a1')
    expect(pushMessage(row({ kind: 'ride_accepted', ride_out_id: 'r1' }))?.path).toBe('ride/r1')
    expect(pushMessage(row({ kind: 'ride_removed', destination_name: 'Talsi' }))).toMatchObject({
      body: "You're no longer on this ride-out: Talsi",
      path: 'inbox',
    })
  })

  it('opens Home for a suspension, the admin area for staff work', () => {
    const own = { display_name: null, rider_id: null }
    expect(pushMessage(row({ ...own, kind: 'account_suspended' }))).toMatchObject({
      body: 'Your account is suspended',
      path: '',
    })
    expect(pushMessage(row({ ...own, kind: 'suspension_kept' }))?.path).toBe('')
    expect(pushMessage(row({ ...own, kind: 'suspension_lifted' }))?.path).toBe('inbox')
    expect(pushMessage(row({ ...own, kind: 'staff_report_new' }))?.path).toBe('admin')
    expect(pushMessage(row({ ...own, kind: 'staff_review_asked' }))?.path).toBe('admin')
  })

  it("opens the group's page for a group becoming more open, which says when and offers Leave", () => {
    const opening = row({
      kind: 'group_opening',
      display_name: null,
      rider_id: null,
      group_id: 'g1',
      destination_name: 'Gaujas līkumi',
    })
    expect(pushMessage(opening)).toMatchObject({
      body: 'Group becoming more open: Gaujas līkumi',
      path: 'groups/g1',
      tag: 'group_opening:g1:',
    })
  })

  it("opens the group's chat for a moderator's decision about the rider's message", () => {
    const own = {
      display_name: null,
      rider_id: null,
      group_id: 'g1',
      destination_name: 'Vidzemes vilki',
    }
    expect(pushMessage(row({ ...own, kind: 'message_removed' }))).toMatchObject({
      body: 'A moderator deleted your message in Vidzemes vilki',
      path: 'groups/g1/chat',
    })
    expect(pushMessage(row({ ...own, kind: 'message_restored' }))?.path).toBe('groups/g1/chat')
  })

  it("opens the chat with the friend for a moderator's decision about a direct message", () => {
    expect(pushMessage(row({ kind: 'direct_message_removed', rider_id: 'f1' }))).toMatchObject({
      body: 'A moderator deleted your message to Anna',
      path: 'friends/f1/chat',
    })
  })

  it('opens the help screen for an SOS, its answers and its end; never says emergency for help', () => {
    const sos = { sos_id: 's1', destination_name: null }
    expect(pushMessage(row({ ...sos, kind: 'sos_urgent' }))).toMatchObject({
      body: 'SOS from Anna. Someone may be hurt',
      path: 'help/s1',
      tag: 'sos_urgent:s1:a1',
    })
    expect(pushMessage(row({ ...sos, kind: 'sos_help' }))?.body).toBe('Anna asks for help')
    // Only a call for help sounds as one: not its answers, nor its end.
    const kinds = Object.keys(KEYS).filter((kind) => pushMessage(row({ ...sos, kind }))?.sos)
    expect(kinds.sort()).toEqual(['sos_help', 'sos_urgent'])
    expect(pushMessage(row({ ...sos, kind: 'sos_ok' }))?.path).toBe('help/s1')
    expect(pushMessage(row({ kind: 'safety_friend_added' }))?.path).toBe('settings/sos/alerted-by')
    expect(pushMessage(row({ kind: 'safety_friend_opted_out' }))?.path).toBe('settings/sos/friends')
    expect(pushMessage(row({ kind: 'service_due', destination_name: 'Honda' }))).toMatchObject({
      body: 'Service due on your Honda',
      path: 'garage',
    })
  })

  it("opens the quest's page for a review of the rider's check-ins, and never gives the reason", () => {
    const review = { display_name: null, rider_id: null, destination_name: 'Liepāja' }
    expect(pushMessage(row({ ...review, kind: 'checkin_approved', quest_id: 'q1' }))).toMatchObject(
      {
        body: 'Your check-ins at Liepāja were approved',
        path: 'quests/q1',
        tag: 'checkin_approved:q1:',
      },
    )
    expect(pushMessage(row({ ...review, kind: 'checkin_rejected', quest_id: 'q1' }))).toMatchObject(
      {
        body: "Your check-ins at Liepāja weren't counted",
        path: 'quests/q1',
      },
    )
    expect(pushMessage(row({ ...review, kind: 'checkin_rejected', quest_id: null }))?.path).toBe(
      'inbox',
    )
  })

  it("opens Quest › Challenges for a friend's challenge", () => {
    expect(
      pushMessage(row({ kind: 'challenge_invite', destination_name: 'Lighthouses' })),
    ).toMatchObject({ body: 'Anna challenges you: Lighthouses', path: 'quest/challenges' })
  })

  it('opens Invitations for an invite, and the group for a request or a request let in', () => {
    const group = { group_id: 'g1', destination_name: 'Gaujas līkumi' }
    expect(pushMessage(row({ ...group, kind: 'group_invite' }))).toMatchObject({
      body: 'Anna invited you to Gaujas līkumi',
      path: 'groups?tab=invites',
    })
    expect(pushMessage(row({ ...group, kind: 'group_request' }))?.path).toBe('groups/g1')
    expect(pushMessage(row({ ...group, kind: 'group_joined', rider_id: null }))?.path).toBe(
      'groups/g1',
    )
  })

  it.each([
    ['en', 1, '1 notification while you rode'],
    ['en', 12, '12 notifications while you rode'],
    ['lv', 1, '1 paziņojums, kamēr brauci'],
    ['lv', 2, '2 paziņojumi, kamēr brauci'],
    ['lv', 10, '10 paziņojumu, kamēr brauci'],
    ['ru', 1, '1 уведомление за время поездки'],
    ['ru', 3, '3 уведомления за время поездки'],
    ['ru', 5, '5 уведомлений за время поездки'],
  ])('sums up a ride in the right plural (%s, %i)', (language, count, body) => {
    const message = summaryMessage({ ...row({ language }), held_other: count })
    expect(message).toMatchObject({ body, path: 'inbox' })
  })

  it.each([
    ['en', 12, 0, '12 messages while you rode', 'chat'],
    ['en', 1, 2, '1 message and 2 notifications while you rode', ''],
    ['lv', 1, 0, '1 ziņa, kamēr brauci', 'chat'],
    ['lv', 10, 3, '10 ziņu un 3 paziņojumi, kamēr brauci', ''],
    ['lv', 21, 0, '21 ziņa, kamēr brauci', 'chat'],
    ['ru', 2, 0, '2 сообщения за время поездки', 'chat'],
    ['ru', 5, 1, '5 сообщений и 1 уведомление за время поездки', ''],
  ])(
    'counts the chat messages that waited (%s, %i and %i)',
    (language, messages, others, body, path) => {
      const message = summaryMessage({
        ...row({ language }),
        held_messages: messages,
        held_other: others,
      })
      // Both: Home, which shows the bell and Chat.
      expect(message).toMatchObject({ body, path, tag: 'riding-summary' })
    },
  )

  it.each([
    ['en', 'New messages in Vidzemes vilki'],
    ['lv', 'Jaunas ziņas grupā Vidzemes vilki'],
    ['ru', 'Новые сообщения в группе Vidzemes vilki'],
    ['et', 'New messages in Vidzemes vilki'],
  ])('says there are new messages in a group, never what or who (%s)', (language, body) => {
    const chat: ChatRow = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/x',
      p256dh: '',
      auth: '',
      language,
      conversation_id: 'c1',
      title: 'Vidzemes vilki',
    }
    // The next push about the chat replaces this one on the phone.
    expect(chatMessage(chat)).toEqual({ body, path: 'chat/c1', tag: 'chat:c1' })
  })

  it('is English for a language it has no lines for, and nothing for an unknown kind', () => {
    expect(pushMessage(row({ language: 'et' }))?.body).toBe('Anna wants to be your friend')
    expect(pushMessage(row({ kind: 'weather' }))).toBeNull()
  })

  it.each([
    ['en', 'New messages from Anna'],
    ['lv', 'Jaunas ziņas: Anna'],
    ['ru', 'Новые сообщения: Anna'],
  ])("names the friend in a friend chat's push, never the text (%s)", (language, body) => {
    const chat: ChatRow = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/x',
      p256dh: '',
      auth: '',
      language,
      conversation_id: 'c2',
      kind: 'friend',
      title: 'Anna',
    }
    expect(chatMessage(chat)).toEqual({ body, path: 'chat/c2', tag: 'chat:c2' })
  })
})
