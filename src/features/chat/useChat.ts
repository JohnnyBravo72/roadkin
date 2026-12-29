import { useCallback, useEffect, useState } from 'react'
import {
  conversationMessages,
  myConversations,
  PAGE,
  type ChatErrorKey,
  type ChatMessage,
  type Conversation,
} from '../../lib/api/chat'
import { useLastReady } from '../../lib/kept/useKept'
import { useChatVersion, useInboxVersion } from '../live/liveContext'

export type ChatsState =
  | { status: 'loading' }
  | { status: 'ready'; value: Conversation[] }
  | { status: 'error'; error: ChatErrorKey }

/**
 * The rider's chats, read again when one of them changes (a new or deleted message) or the inbox
 * does (joining or leaving a group). The last good list stays while the next one comes.
 */
export function useConversations(enabled = true): { state: ChatsState; reload: () => void } {
  const [attempt, setAttempt] = useState(0)
  const chat = useChatVersion()
  const inbox = useInboxVersion()
  const [state, setState] = useState<ChatsState>({ status: 'loading' })

  useEffect(() => {
    if (!enabled) return
    let current = true
    void myConversations().then((result) => {
      if (!current) return
      setState((last) =>
        result.ok
          ? { status: 'ready', value: result.value }
          : last.status === 'ready'
            ? last
            : { status: 'error', error: result.error },
      )
    })
    return () => {
      current = false
    }
  }, [enabled, attempt, chat, inbox])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const kept = useLastReady<ChatsState>(enabled ? 'chats' : null, state)
  return { state: enabled ? kept : { status: 'loading' }, reload }
}

/** Unread messages in chats the rider hasn't muted: Home's pill. */
export function unreadTotal(chats: readonly Conversation[]): number {
  return chats.reduce((sum, chat) => (chat.muted ? sum : sum + chat.unread), 0)
}

export interface MessagesState {
  status: 'loading' | 'ready' | 'error'
  error: ChatErrorKey | null
  /** Oldest first. */
  messages: ChatMessage[]
  /** There may be older ones to load. */
  hasOlder: boolean
  loadingOlder: boolean
}

/**
 * One chat's messages, oldest first. The newest page is read again on every change, and replaces
 * what was there from its first message on, so deletes and new messages show; older pages the
 * rider loaded stay. Only kept in memory: nothing is stored on the phone.
 */
export function useChatMessages(conversationId: string) {
  const live = useChatVersion()
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<MessagesState & { conversationId: string }>({
    conversationId,
    status: 'loading',
    error: null,
    messages: [],
    hasOlder: false,
    loadingOlder: false,
  })

  useEffect(() => {
    let current = true
    void conversationMessages(conversationId).then((result) => {
      if (!current) return
      setState((last) => {
        const mine = last.conversationId === conversationId ? last : null
        if (!result.ok) {
          return mine && mine.status === 'ready'
            ? mine
            : { ...emptyState(conversationId), status: 'error', error: result.error }
        }
        const newest = result.value
        const first = newest[0]?.id
        const older =
          mine && first !== undefined ? mine.messages.filter((message) => message.id < first) : []
        return {
          conversationId,
          status: 'ready',
          error: null,
          messages: [...older, ...newest],
          hasOlder: older.length > 0 ? (mine?.hasOlder ?? false) : newest.length >= PAGE,
          loadingOlder: false,
        }
      })
    })
    return () => {
      current = false
    }
  }, [conversationId, live, attempt])

  const loadOlder = useCallback(() => {
    const oldest = state.messages[0]?.id
    if (oldest === undefined || state.loadingOlder) return
    setState((last) => ({ ...last, loadingOlder: true }))
    void conversationMessages(conversationId, oldest).then((result) => {
      setState((last) => {
        if (last.conversationId !== conversationId) return last
        if (!result.ok) return { ...last, loadingOlder: false }
        const known = new Set(last.messages.map((message) => message.id))
        const page = result.value.filter((message) => !known.has(message.id))
        return {
          ...last,
          messages: [...page, ...last.messages],
          hasOlder: result.value.length >= PAGE,
          loadingOlder: false,
        }
      })
    })
  }, [conversationId, state.messages, state.loadingOlder])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const shown: MessagesState =
    state.conversationId === conversationId ? state : emptyState(conversationId)
  return { ...shown, loadOlder, reload }
}

function emptyState(conversationId: string): MessagesState & { conversationId: string } {
  return {
    conversationId,
    status: 'loading',
    error: null,
    messages: [],
    hasOlder: false,
    loadingOlder: false,
  }
}
