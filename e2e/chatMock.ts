import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'
import { uploadedFile, type StoredFile } from './profileMock'
import { RIDER } from './supabaseMock'

/**
 * Chat (M7 task 12) answered inside the test like the database's functions. Who reads what, the
 * limits and blocks are the database's rules (supabase/tests/group_chat.test.sql); this keeps just
 * enough state for the screens. The rows are copied, so one test can't change another's. Every
 * call is recorded. Register after mockSupabaseAuth.
 */
export interface ChatRow {
  id: string
  kind: 'group' | 'friend'
  group_id: string | null
  title: string
  photo_path: string | null
  my_role: 'owner' | 'admin' | 'member' | null
  unread: number
  muted: boolean
  /** A friend chat's friend, and whether the rider may write (task 13). */
  rider_id: string | null
  can_write: boolean
}

export interface MessageRow {
  id: number
  sender_id: string
  display_name: string | null
  avatar_path: string | null
  body: string | null
  created_at: string
  deleted_by: 'sender' | 'group_admin' | 'moderator' | null
  /** A location pin or a photo (M9b, D83), with its place while it is shown, or its files. */
  kind?: 'text' | 'pin' | 'photo'
  pin_lat?: number | null
  pin_lng?: number | null
  pin_accuracy_m?: number | null
  pin_until?: string | null
  photo_path?: string | null
  photo_preview_path?: string | null
  photo_width?: number | null
  photo_height?: number | null
}

/** A moderator's removal of the rider's own message (part 3), in one chat. */
export interface RemovalRow {
  id: string
  conversation: string
  message_id: number
  reason: string
  created_at: string
  review_asked_at: string | null
  review_answer: 'kept' | 'restored' | null
}

export interface ChatServer {
  chats: ChatRow[]
  /** The friends the signed-in rider may write to (can_message). */
  canMessage: string[]
  removals: RemovalRow[]
  /** Whether pins and photos may be sent (chat_extras, its switch; M9b): direct messages, groups. */
  extras: boolean
  groupExtras: boolean
  /** The chat-photos bucket (M9b task 4): uploads, and the names downloaded, in order. */
  files: Map<string, StoredFile>
  downloads: string[]
  /** Photo slots asked for: slot, its chat. */
  slots: Map<string, string>
  /** By chat, oldest first. */
  messages: Record<string, MessageRow[]>
  /** What the next call of a function answers instead: an error message, for send_message. */
  next: Partial<Record<string, string>>
  calls: { fn: string; body: Record<string, unknown> }[]
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
}

const FUNCTIONS = [
  'my_conversations',
  'conversation_messages',
  'send_message',
  'delete_message',
  'mark_read',
  'mute_conversation',
  'report_message',
  'my_message_removals',
  'ask_message_removal_review',
  'can_message',
  'open_direct_chat',
  'send_pin',
  'chat_extras',
  'start_photo',
  'send_photo',
]

export function chatRow(extra: Partial<ChatRow> & Pick<ChatRow, 'id' | 'title'>): ChatRow {
  return {
    kind: 'group',
    group_id: null,
    photo_path: null,
    my_role: 'member',
    unread: 0,
    muted: false,
    rider_id: null,
    can_write: true,
    ...extra,
  }
}

export function messageRow(
  extra: Partial<MessageRow> & Pick<MessageRow, 'id' | 'sender_id' | 'body'>,
): MessageRow {
  return {
    display_name: null,
    avatar_path: null,
    created_at: new Date().toISOString(),
    deleted_by: null,
    ...extra,
  }
}

export async function mockChatServer(
  page: Page,
  init: Partial<
    Pick<ChatServer, 'chats' | 'messages' | 'removals' | 'canMessage' | 'extras' | 'groupExtras'>
  > & {
    files?: Iterable<[string, StoredFile]>
  } = {},
): Promise<ChatServer> {
  const server: ChatServer = {
    chats: structuredClone(init.chats ?? []),
    canMessage: [...(init.canMessage ?? [])],
    removals: structuredClone(init.removals ?? []),
    extras: init.extras ?? true,
    // Groups start off, as on the live project (D83).
    groupExtras: init.groupExtras ?? false,
    files: new Map(init.files ?? []),
    downloads: [],
    slots: new Map(),
    messages: structuredClone(init.messages ?? {}),
    next: {},
    calls: [],
  }
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({
      status,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })
  const refuse = (route: Route, message: string) =>
    json(route, { code: message.startsWith('chat.unavailable') ? '42501' : '22023', message }, 400)
  const listOf = (chat: unknown) => (server.messages[String(chat)] ??= [])
  // Each kind of chat has its switch.
  const extrasOn = (conversation: unknown) => {
    const chat = server.chats.find((row) => row.id === conversation)
    return chat ? (chat.kind === 'group' ? server.groupExtras : server.extras) : false
  }
  let nextId = 1000

  await page.route(new RegExp(`/rest/v1/rpc/(${FUNCTIONS.join('|')})$`), (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const fn = new URL(request.url()).pathname.replace('/rest/v1/rpc/', '')
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>
    server.calls.push({ fn, body })
    if (fn in server.next) {
      const message = server.next[fn] as string
      delete server.next[fn]
      return refuse(route, message)
    }

    switch (fn) {
      case 'my_conversations':
        return json(
          route,
          server.chats.map((chat) => {
            const last = listOf(chat.id).at(-1)
            return {
              ...chat,
              last_at: last?.created_at ?? null,
              last_body: last?.body ?? null,
              last_sender: last?.display_name ?? null,
              last_mine: last ? last.sender_id === RIDER.id : null,
              last_kind: last?.kind ?? 'text',
            }
          }),
        )
      case 'conversation_messages': {
        const before = typeof body.before === 'number' ? body.before : Infinity
        const page = Number(body.page ?? 50)
        const rows = listOf(body.conversation)
          .filter((message) => message.id < before)
          .slice(-page)
          .reverse()
          .map((message) => ({ ...message, mine: message.sender_id === RIDER.id }))
        return json(route, rows)
      }
      case 'send_message': {
        const id = nextId++
        listOf(body.conversation).push(
          messageRow({
            id,
            sender_id: RIDER.id,
            display_name: 'Anna Ozola',
            body: String(body.body).trim(),
          }),
        )
        return json(route, id)
      }
      case 'delete_message': {
        for (const list of Object.values(server.messages)) {
          const message = list.find((row) => row.id === body.message)
          if (message && message.deleted_by === null) {
            message.body = null
            message.pin_lat = message.pin_lng = message.pin_accuracy_m = null
            message.pin_until = null
            message.photo_path = message.photo_preview_path = null
            message.photo_width = message.photo_height = null
            message.deleted_by = message.sender_id === RIDER.id ? 'sender' : 'group_admin'
            return json(route, 'deleted')
          }
        }
        return json(route, 'not_found')
      }
      case 'mark_read': {
        const chat = server.chats.find((row) => row.id === body.conversation)
        if (chat) chat.unread = 0
        return json(route, null)
      }
      case 'mute_conversation': {
        const chat = server.chats.find((row) => row.id === body.conversation)
        if (!chat) return json(route, false)
        chat.muted = body.muted === true
        return json(route, chat.muted)
      }
      case 'report_message':
        return json(route, 'sent')
      case 'my_message_removals':
        return json(
          route,
          server.removals
            .filter((removal) => removal.conversation === body.conversation)
            .map((removal) => ({ ...removal, conversation: undefined })),
        )
      case 'can_message':
        return json(route, server.canMessage.includes(String(body.rider)))
      case 'open_direct_chat': {
        if (!server.canMessage.includes(String(body.rider)))
          return json(route, { code: '42501', message: 'chat.unavailable' }, 400)
        let chat = server.chats.find((row) => row.rider_id === body.rider)
        if (!chat) {
          chat = chatRow({
            id: `dm-${String(body.rider)}`,
            title: '',
            kind: 'friend',
            my_role: null,
            rider_id: String(body.rider),
          })
          server.chats.push(chat)
        }
        return json(route, chat.id)
      }
      case 'send_pin': {
        const id = nextId++
        listOf(body.conversation).push(
          messageRow({
            id,
            sender_id: RIDER.id,
            display_name: 'Anna Ozola',
            body: null,
            kind: 'pin',
            pin_lat: Number(body.lat),
            pin_lng: Number(body.lng),
            pin_accuracy_m: Math.ceil(Number(body.accuracy)),
            pin_until: new Date(Date.now() + 3 * 3600_000).toISOString(),
          }),
        )
        return json(route, id)
      }
      case 'start_photo': {
        if (!extrasOn(body.conversation)) {
          return json(route, { code: '42501', message: 'chat.photos_off' }, 400)
        }
        const slot = `00000000-0000-4000-8000-${String(server.slots.size + 1).padStart(12, '0')}`
        server.slots.set(slot, String(body.conversation))
        return json(route, slot)
      }
      case 'send_photo': {
        const slot = String(body.slot)
        const conversation = server.slots.get(slot)
        if (!conversation) return refuse(route, 'chat.photo_slot')
        const named = (ending: string) =>
          ['webp', 'jpg']
            .map((extension) => `${RIDER.id}/${slot}${ending}.${extension}`)
            .find((path) => server.files.has(path))
        const photo = named('')
        const preview = named('-preview')
        if (!photo || !preview) return refuse(route, 'chat.photo_missing')
        server.slots.delete(slot)
        const id = nextId++
        listOf(conversation).push(
          messageRow({
            id,
            sender_id: RIDER.id,
            display_name: 'Anna Ozola',
            body: null,
            kind: 'photo',
            photo_path: photo,
            photo_preview_path: preview,
            photo_width: Number(body.width),
            photo_height: Number(body.height),
          }),
        )
        return json(route, id)
      }
      case 'chat_extras':
        return json(route, extrasOn(body.conversation))
      case 'ask_message_removal_review': {
        const removal = server.removals.find((row) => row.id === body.removal)
        if (!removal) return json(route, 'none')
        if (removal.review_asked_at) return json(route, 'already')
        removal.review_asked_at = new Date().toISOString()
        return json(route, 'sent')
      }
      default:
        return route.fallback()
    }
  })

  // The chat-photos bucket: uploads only into the rider's own folder for a slot they asked for
  // (the database's rule: supabase/tests/chat_photos.test.sql), downloads of what is there.
  await page.route(/\/storage\/v1\/object\/(?:authenticated\/)?chat-photos\/(.+)$/, (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = decodeURIComponent(
      /chat-photos\/(.+)$/.exec(new URL(request.url()).pathname)?.[1] ?? '',
    )
    if (request.method() === 'GET') {
      server.downloads.push(path)
      const file = server.files.get(path)
      if (!file)
        return json(
          route,
          { statusCode: '404', error: 'not_found', message: 'Object not found' },
          400,
        )
      return route.fulfill({
        status: 200,
        headers: CORS,
        contentType: file.contentType,
        body: file.bytes,
      })
    }
    if (request.method() === 'POST') {
      const own = new RegExp(`^${RIDER.id}/([0-9a-f-]{36})(-preview)?\\.(webp|jpg)$`).exec(path)
      if (!own || !server.slots.has(own[1])) {
        return json(
          route,
          {
            statusCode: '403',
            error: 'Unauthorized',
            message: 'new row violates row-level security policy',
          },
          400,
        )
      }
      if (server.files.has(path)) {
        return json(
          route,
          { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' },
          400,
        )
      }
      server.files.set(path, uploadedFile(request))
      return json(route, { Key: `chat-photos/${path}`, Id: path })
    }
    return route.fallback()
  })
  return server
}
