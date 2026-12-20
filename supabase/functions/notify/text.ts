/**
 * What a push says and opens (RK-206). The lines are the inbox's own (src/i18n, `inbox.*`);
 * text.test.ts keeps the two the same. One row of push_job() in, one notification out.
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
}

/** One row of push_summary_job(): how much waited while the rider rode (D63). */
export interface SummaryRow {
  endpoint: string
  p256dh: string
  auth: string
  language: string
  held_other: number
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
}

/** Null for a kind this version doesn't know. */
export function pushMessage(row: PushRow): PushMessage | null {
  const language = row.language in LINES ? row.language : 'en'
  const line = LINES[language][row.kind]
  if (!line) return null
  return {
    body: line(row.display_name ?? A_RIDER[language], row.destination_name ?? ''),
    path: pathOf(row),
    tag: `${row.kind}:${row.ride_out_id ?? row.group_id ?? ''}:${row.rider_id ?? ''}`,
  }
}

/** In each language's own plural forms (Intl.PluralRules). */
const SUMMARIES: Record<string, Partial<Record<Intl.LDMLPluralRule, string>>> = {
  en: { one: 'notification while you rode', other: 'notifications while you rode' },
  lv: {
    zero: 'paziņojumu, kamēr brauci',
    one: 'paziņojums, kamēr brauci',
    other: 'paziņojumi, kamēr brauci',
  },
  ru: {
    one: 'уведомление за время поездки',
    few: 'уведомления за время поездки',
    many: 'уведомлений за время поездки',
    other: 'уведомления за время поездки',
  },
}

/** "2 notifications while you rode": one push when riding mode ends, instead of each. */
export function summaryMessage(row: SummaryRow): PushMessage {
  const language = row.language in SUMMARIES ? row.language : 'en'
  const forms = SUMMARIES[language]
  const form = new Intl.PluralRules(language).select(row.held_other)
  return {
    body: `${row.held_other} ${forms[form] ?? forms.other}`,
    path: 'inbox',
    tag: 'riding-summary',
  }
}

function pathOf(row: PushRow): string {
  if (row.kind === 'friend_request') return 'friends?tab=requests'
  if (row.kind === 'contact_opted_out') return 'settings/sos/contacts'
  // Home shows a suspension: why, until when, and the review.
  if (row.kind === 'account_suspended' || row.kind === 'suspension_kept') return ''
  if (row.kind.startsWith('staff_')) return 'admin'
  if (row.kind === 'friend_accepted' && row.rider_id) return `friends/${row.rider_id}`
  // The group's page: when it becomes more open (with Leave), the requests, the group joined.
  if (row.kind === 'group_invite') return 'groups?tab=invites'
  if (row.kind.startsWith('group_') && row.group_id) return `groups/${row.group_id}`
  // A ride the rider was taken off can't be opened: the inbox says what happened.
  if (row.ride_out_id) return `ride/${row.ride_out_id}`
  return 'inbox'
}
