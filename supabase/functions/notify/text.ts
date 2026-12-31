/**
 * What a push says and opens (RK-206). The lines are the inbox's own (src/i18n, `inbox.*`);
 * text.test.ts keeps the two the same. One row of push_job() in, one notification out. Chat
 * messages and the riding summary have their own lines here, as no inbox entry shows them.
 */

export interface PushRow {
  endpoint: string
  p256dh: string
  auth: string
  language: string
  kind: string
  display_name: string | null
  rider_id: string | null
  ride_out_id: string | null
  destination_name: string | null
  group_id: string | null
  /** The SOS an entry is about (M6 task 6); missing from a database before it. */
  sos_id?: string | null
  /** The quest a review of check-ins is about (M10 task 5). Never the reason: that is inbox only. */
  quest_id?: string | null
}

/** One row of push_summary_job(): how much waited while the rider rode (D63). */
export interface SummaryRow {
  endpoint: string
  p256dh: string
  auth: string
  language: string
  held_other: number
  /** Chat messages (M7 task 12); missing from a database without them. */
  held_messages?: number
}

/** One row of push_chat_job(): new messages in a chat, never what they say or who wrote them. */
export interface ChatRow {
  endpoint: string
  p256dh: string
  auth: string
  language: string
  conversation_id: string
  /** 'group' or 'friend' (task 13). */
  kind?: string
  /** The group's name, or a friend chat's friend's. */
  title: string | null
}

type Line = (name: string, destination: string) => string

export const LINES: Record<string, Record<string, Line>> = {
  en: {
    friend_request: (name) => `${name} wants to be your friend`,
    friend_accepted: (name) => `${name} accepted your friend request`,
    ride_request: (name, destination) => `${name} asks to join: ${destination}`,
    ride_accepted: (_, destination) => `You're in: ${destination}`,
    ride_plan_changed: (_, destination) => `Plan changed: ${destination}`,
    ride_cancelled: (_, destination) => `Ride-out cancelled: ${destination}`,
    ride_removed: (_, destination) => `You're no longer on this ride-out: ${destination}`,
    contact_opted_out: () => 'One of your emergency contacts opted out',
    account_suspended: () => 'Your account is suspended',
    suspension_lifted: () => 'Your account is no longer suspended',
    suspension_kept: () => 'Your review is done: the suspension stays',
    staff_report_new: () => 'New reports to review',
    staff_review_asked: () => 'A request to review a suspension',
    group_opening: (_, group) => `Group becoming more open: ${group}`,
    group_invite: (name, group) => `${name} invited you to ${group}`,
    group_request: (name, group) => `${name} asks to join ${group}`,
    group_joined: (_, group) => `You're in the group: ${group}`,
    group_ride: (name, destination) => `${name} plans a group ride: ${destination}`,
    group_reset: (_, group) => `A moderator changed your group: ${group}`,
    group_reset_kept: (_, group) => `Your review is done: the change to ${group} stays`,
    group_reset_restored: (_, group) => `Your review is done: ${group} is as it was`,
    report_actioned: () => 'We looked at your report and took action',
    report_dismissed: () => 'We looked at your report and took no action',
    message_removed: (_, group) => `A moderator deleted your message in ${group}`,
    message_removed_kept: (_, group) =>
      `Your review is done: your message in ${group} stays deleted`,
    message_restored: (_, group) => `Your review is done: your message in ${group} is back`,
    direct_message_removed: (name) => `A moderator deleted your message to ${name}`,
    direct_message_removed_kept: (name) =>
      `Your review is done: your message to ${name} stays deleted`,
    direct_message_restored: (name) => `Your review is done: your message to ${name} is back`,
    sos_urgent: (name) => `SOS from ${name}. Someone may be hurt`,
    sos_help: (name) => `${name} asks for help`,
    sos_answer: (name) => `${name} answered your request for help`,
    sos_ok: (name) => `${name} is OK`,
    sos_expired: (name) => `${name}'s request for help ended by itself`,
    safety_friend_added: (name) => `${name} picked you to get their SOS`,
    safety_friend_opted_out: (name) => `${name} won't get your SOS`,
    service_due: (_, bike) => `Service due on your ${bike}`,
    checkin_approved: (_, quest) => `Your check-ins at ${quest} were approved`,
    checkin_rejected: (_, quest) => `Your check-ins at ${quest} weren't counted`,
    challenge_invite: (name, quest) => `${name} challenges you: ${quest}`,
  },
  lv: {
    friend_request: (name) => `${name} vēlas būt tavs draugs`,
    friend_accepted: (name) => `${name} pieņēma tavu draudzības pieprasījumu`,
    ride_request: (name, destination) => `${name} lūdz pievienoties: ${destination}`,
    ride_accepted: (_, destination) => `Tu brauc līdzi: ${destination}`,
    ride_plan_changed: (_, destination) => `Plāns mainīts: ${destination}`,
    ride_cancelled: (_, destination) => `Izbrauciens atcelts: ${destination}`,
    ride_removed: (_, destination) => `Tu vairs nebrauc šajā izbraucienā: ${destination}`,
    contact_opted_out: () => 'Viena no tavām ārkārtas kontaktpersonām atteicās',
    account_suspended: () => 'Tavs konts ir apturēts',
    suspension_lifted: () => 'Tavs konts vairs nav apturēts',
    suspension_kept: () => 'Pārskatīšana pabeigta: apturēšana paliek spēkā',
    staff_report_new: () => 'Jauni ziņojumi izskatīšanai',
    staff_review_asked: () => 'Lūgums pārskatīt apturēšanu',
    group_opening: (_, group) => `Grupa kļūs atvērtāka: ${group}`,
    group_invite: (name, group) => `${name} tevi ielūdza grupā: ${group}`,
    group_request: (name, group) => `${name} lūdz pievienoties grupai: ${group}`,
    group_joined: (_, group) => `Tu esi grupā: ${group}`,
    group_ride: (name, destination) => `${name} plāno grupas braucienu: ${destination}`,
    group_reset: (_, group) => `Moderators mainīja tavu grupu: ${group}`,
    group_reset_kept: (_, group) => `Pārskatīšana pabeigta: izmaiņas grupā ${group} paliek`,
    group_reset_restored: (_, group) => `Pārskatīšana pabeigta: grupa ${group} ir kā agrāk`,
    report_actioned: () => 'Mēs izskatījām tavu ziņojumu un rīkojāmies',
    report_dismissed: () => 'Mēs izskatījām tavu ziņojumu un nerīkojāmies',
    message_removed: (_, group) => `Moderators izdzēsa tavu ziņu grupā ${group}`,
    message_removed_kept: (_, group) =>
      `Pārskatīšana pabeigta: tava ziņa grupā ${group} paliek izdzēsta`,
    message_restored: (_, group) => `Pārskatīšana pabeigta: tava ziņa grupā ${group} ir atjaunota`,
    direct_message_removed: (name) => `Moderators izdzēsa tavu ziņu. Saruna: ${name}`,
    direct_message_removed_kept: (name) =>
      `Pārskatīšana pabeigta: tava ziņa paliek izdzēsta. Saruna: ${name}`,
    direct_message_restored: (name) =>
      `Pārskatīšana pabeigta: tava ziņa ir atjaunota. Saruna: ${name}`,
    sos_urgent: (name) => `SOS: ${name}. Iespējams, kāds ir cietis`,
    sos_help: (name) => `${name} lūdz palīdzību`,
    sos_answer: (name) => `${name} atbildēja uz tavu palīdzības lūgumu`,
    sos_ok: (name) => `${name} ir kārtībā`,
    sos_expired: (name) => `Palīdzības lūgums beidzās pats: ${name}`,
    safety_friend_added: (name) => `${name} izvēlējās tevi saņemt savu SOS`,
    safety_friend_opted_out: (name) => `${name} nesaņems tavu SOS`,
    service_due: (_, bike) => `Laiks apkopei: ${bike}`,
    checkin_approved: (_, quest) => `Tavas atzīmes apstiprinātas: ${quest}`,
    checkin_rejected: (_, quest) => `Tavas atzīmes netika ieskaitītas: ${quest}`,
    challenge_invite: (name, quest) => `${name} izaicina tevi: ${quest}`,
  },
  ru: {
    friend_request: (name) => `${name} хочет добавить тебя в друзья`,
    friend_accepted: (name) => `${name} теперь у тебя в друзьях`,
    ride_request: (name, destination) => `${name} просится в выезд: ${destination}`,
    ride_accepted: (_, destination) => `Ты едешь: ${destination}`,
    ride_plan_changed: (_, destination) => `План изменился: ${destination}`,
    ride_cancelled: (_, destination) => `Выезд отменён: ${destination}`,
    ride_removed: (_, destination) => `Ты больше не в этом выезде: ${destination}`,
    contact_opted_out: () => 'Один из твоих экстренных контактов отказался',
    account_suspended: () => 'Твой аккаунт приостановлен',
    suspension_lifted: () => 'Твой аккаунт больше не приостановлен',
    suspension_kept: () => 'Решение пересмотрено: приостановка остаётся в силе',
    staff_report_new: () => 'Новые жалобы на рассмотрение',
    staff_review_asked: () => 'Просьба пересмотреть приостановку',
    group_opening: (_, group) => `Группа станет открытее: ${group}`,
    group_invite: (name, group) => `${name} приглашает тебя в группу: ${group}`,
    group_request: (name, group) => `${name} просится в группу: ${group}`,
    group_joined: (_, group) => `Ты в группе: ${group}`,
    group_ride: (name, destination) => `${name} планирует выезд группы: ${destination}`,
    group_reset: (_, group) => `Модератор изменил твою группу: ${group}`,
    group_reset_kept: (_, group) => `Решение пересмотрено: изменение в группе ${group} остаётся`,
    group_reset_restored: (_, group) => `Решение пересмотрено: группа ${group} снова как была`,
    report_actioned: () => 'Мы рассмотрели твою жалобу и приняли меры',
    report_dismissed: () => 'Мы рассмотрели твою жалобу и не стали принимать меры',
    message_removed: (_, group) => `Модератор удалил твоё сообщение в группе ${group}`,
    message_removed_kept: (_, group) =>
      `Решение пересмотрено: твоё сообщение в группе ${group} остаётся удалённым`,
    message_restored: (_, group) =>
      `Решение пересмотрено: твоё сообщение в группе ${group} восстановлено`,
    direct_message_removed: (name) => `Модератор удалил твоё сообщение. Чат: ${name}`,
    direct_message_removed_kept: (name) =>
      `Решение пересмотрено: твоё сообщение остаётся удалённым. Чат: ${name}`,
    direct_message_restored: (name) =>
      `Решение пересмотрено: твоё сообщение восстановлено. Чат: ${name}`,
    sos_urgent: (name) => `SOS: ${name}. Возможно, кто-то пострадал`,
    sos_help: (name) => `${name} просит о помощи`,
    sos_answer: (name) => `Ответ на твою просьбу о помощи: ${name}`,
    sos_ok: (name) => `${name}: всё в порядке`,
    sos_expired: (name) => `Просьба о помощи завершилась сама: ${name}`,
    safety_friend_added: (name) => `Ты будешь получать SOS: ${name}`,
    safety_friend_opted_out: (name) => `${name} не будет получать твой SOS`,
    service_due: (_, bike) => `Пора на ТО: ${bike}`,
    checkin_approved: (_, quest) => `Твои отметки одобрены: ${quest}`,
    checkin_rejected: (_, quest) => `Твои отметки не засчитаны: ${quest}`,
    challenge_invite: (name, quest) => `${name} бросает тебе вызов: ${quest}`,
  },
}

export const A_RIDER: Record<string, string> = { en: 'A rider', lv: 'Kāds braucējs', ru: 'Райдер' }

/** What the service worker gets (public/push-sw.js). */
export interface PushMessage {
  body: string
  /** Where a tap goes, below the app's own address. */
  path: string
  /** The same news again replaces the notification on the phone instead of adding one. */
  tag: string
  /** Someone asks for help: the Android app shows and sounds it apart from the rest (N6). */
  sos?: true
}

/** Null for a kind this version doesn't know. */
export function pushMessage(row: PushRow): PushMessage | null {
  const language = row.language in LINES ? row.language : 'en'
  const line = LINES[language][row.kind]
  if (!line) return null
  return {
    body: line(row.display_name ?? A_RIDER[language], row.destination_name ?? ''),
    path: pathOf(row),
    tag: `${row.kind}:${row.ride_out_id ?? row.group_id ?? row.sos_id ?? row.quest_id ?? ''}:${row.rider_id ?? ''}`,
    ...(row.kind === 'sos_urgent' || row.kind === 'sos_help' ? { sos: true as const } : {}),
  }
}

export const CHAT_LINES: Record<string, (group: string) => string> = {
  en: (group) => `New messages in ${group}`,
  lv: (group) => `Jaunas ziņas grupā ${group}`,
  ru: (group) => `Новые сообщения в группе ${group}`,
}

/** A friend chat's: the friend's name, in the nominative, so after a colon where it must be. */
export const FRIEND_CHAT_LINES: Record<string, (name: string) => string> = {
  en: (name) => `New messages from ${name}`,
  lv: (name) => `Jaunas ziņas: ${name}`,
  ru: (name) => `Новые сообщения: ${name}`,
}

/**
 * "New messages in Vidzemes vilki", or "New messages from Anna" (task 13): opens the chat; the
 * next one replaces it on the phone.
 */
export function chatMessage(row: ChatRow): PushMessage {
  const language = row.language in CHAT_LINES ? row.language : 'en'
  const lines = row.kind === 'friend' ? FRIEND_CHAT_LINES : CHAT_LINES
  return {
    body: lines[language](row.title ?? ''),
    path: `chat/${row.conversation_id}`,
    tag: `chat:${row.conversation_id}`,
  }
}

type Forms = Partial<Record<Intl.LDMLPluralRule, string>>

/** The riding summary's words, in each language's own plural forms (Intl.PluralRules). */
const SUMMARIES: Record<string, { messages: Forms; others: Forms; and: string; rode: string }> = {
  en: {
    messages: { one: 'message', other: 'messages' },
    others: { one: 'notification', other: 'notifications' },
    and: 'and',
    rode: ' while you rode',
  },
  lv: {
    messages: { zero: 'ziņu', one: 'ziņa', other: 'ziņas' },
    others: { zero: 'paziņojumu', one: 'paziņojums', other: 'paziņojumi' },
    and: 'un',
    rode: ', kamēr brauci',
  },
  ru: {
    messages: { one: 'сообщение', few: 'сообщения', many: 'сообщений', other: 'сообщения' },
    others: { one: 'уведомление', few: 'уведомления', many: 'уведомлений', other: 'уведомления' },
    and: 'и',
    rode: ' за время поездки',
  },
}

/**
 * "12 messages and 2 notifications while you rode": one push when riding mode ends, instead of
 * each. Opens the chats, the inbox, or Home when there are both (it shows the two).
 */
export function summaryMessage(row: SummaryRow): PushMessage {
  const language = row.language in SUMMARIES ? row.language : 'en'
  const words = SUMMARIES[language]
  const plural = new Intl.PluralRules(language)
  const counted = (count: number, forms: Forms) =>
    `${count} ${forms[plural.select(count)] ?? forms.other}`
  const messages = row.held_messages ?? 0
  const parts = [
    messages > 0 ? counted(messages, words.messages) : null,
    row.held_other > 0 || messages === 0 ? counted(row.held_other, words.others) : null,
  ].filter((part) => part !== null)
  return {
    body: parts.join(` ${words.and} `) + words.rode,
    path: parts.length > 1 ? '' : messages > 0 ? 'chat' : 'inbox',
    tag: 'riding-summary',
  }
}

function pathOf(row: PushRow): string {
  // An SOS, its answers and its end: the help screen (M6 task 6).
  if (row.kind.startsWith('sos_') && row.sos_id) return `help/${row.sos_id}`
  if (row.kind === 'safety_friend_added') return 'settings/sos/alerted-by'
  if (row.kind === 'safety_friend_opted_out') return 'settings/sos/friends'
  // A service that is due (M8 task 4): the Garage, where each bike shows its next one.
  if (row.kind === 'service_due') return 'garage'
  // A review of the rider's check-ins (M10 task 5): the quest's page says where they stand.
  if (row.kind.startsWith('checkin_') && row.quest_id) return `quests/${row.quest_id}`
  // A friend's challenge (M11 task 2): Quest › Challenges.
  if (row.kind === 'challenge_invite') return 'quest/challenges'
  if (row.kind === 'friend_request') return 'friends?tab=requests'
  if (row.kind === 'contact_opted_out') return 'settings/sos/contacts'
  // Home shows a suspension: why, until when, and the review.
  if (row.kind === 'account_suspended' || row.kind === 'suspension_kept') return ''
  if (row.kind.startsWith('staff_')) return 'admin'
  if (row.kind === 'friend_accepted' && row.rider_id) return `friends/${row.rider_id}`
  // The group's page: when it becomes more open (with Leave), the requests, the group joined.
  if (row.kind === 'group_invite') return 'groups?tab=invites'
  // A moderator's decision about a message: the chat, where the message says why.
  if (row.kind.startsWith('direct_message_') && row.rider_id) return `friends/${row.rider_id}/chat`
  if (row.kind.startsWith('message_') && row.group_id) return `groups/${row.group_id}/chat`
  if (row.kind.startsWith('group_') && row.group_id) return `groups/${row.group_id}`
  // A ride the rider was taken off can't be opened: the inbox says what happened.
  if (row.ride_out_id) return `ride/${row.ride_out_id}`
  return 'inbox'
}
