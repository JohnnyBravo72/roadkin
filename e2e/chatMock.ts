import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'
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
}

export interface MessageRow {
  id: number
  sender_id: string
  display_name: string | null
  avatar_path: string | null
  body: string | null
  created_at: string
  deleted_by: 'sender' | 'group_admin' | 'moderator' | null
}

export interface ChatServer {
  chats: ChatRow[]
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
]

export function chatRow(extra: Partial<ChatRow> & Pick<ChatRow, 'id' | 'title'>): ChatRow {
  return {
    kind: 'group',
    group_id: null,
    photo_path: null,
    my_role: 'member',
    unread: 0,
    muted: false,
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
  init: Partial<Pick<ChatServer, 'chats' | 'messages'>> = {},
): Promise<ChatServer> {
  const server: ChatServer = {
    chats: structuredClone(init.chats ?? []),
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
          if (message && message.body !== null) {
            message.body = null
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
      default:
        return route.fallback()
    }
  })
  return server
}
