import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { groupPath, paths, riderPath } from '../app/paths'
import { BackButton } from '../components/BackButton'
import { Icon } from '../components/icons/Icon'
import { useSheet } from '../components/sheet/sheetContext'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { Composer } from '../features/chat/Composer'
import { MessageList } from '../features/chat/MessageList'
import { MessageSheet } from '../features/chat/MessageSheet'
import { RemovalSheet } from '../features/chat/RemovalSheet'
import { PhotoSheet } from '../features/chat/PhotoSheet'
import { SendPhotoSheet } from '../features/chat/SendPhotoSheet'
import { ShareLocationSheet } from '../features/chat/ShareLocationSheet'
import { useChatMessages, useConversations } from '../features/chat/useChat'
import { ChatBadge } from '../features/chat/ChatBadge'
import { useLiveNow } from '../features/live/liveContext'
import {
  chatExtras,
  markRead,
  muteConversation,
  type ChatMessage,
  type Conversation,
} from '../lib/api/chat'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useOnline } from '../pwa/useOnline'
import './KinScreen.css'
import '../features/chat/Chat.css'

/** Within this many pixels of the end, a new message scrolls the chat down to it. */
const NEAR_END_PX = 120

/**
 * One chat (/chat/<id>, M7 task 12, RK-205; DESIGN.md, Chat): the group's name (to its page) and
 * Mute at the top, the messages, newest at the bottom, and the message field where the tab bar
 * would be (the SOS pill stays). New messages arrive live; reading them marks the chat read, which
 * nobody else learns. A chat the rider may not read (any more) can't be opened, whatever the
 * reason.
 */
export function ChatScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()
  const { conversationId = '' } = useParams()

  if (status === 'signedIn') return <ChatView conversationId={conversationId} />
  return (
    <div className="wrap inner">
      <div className="first-row backbar">
        <BackButton fallback={paths.chat} />
      </div>
      {status === 'signedOut' ? <SignInFirst text={t('chat.signInFirst')} /> : null}
    </div>
  )
}

function ChatView({ conversationId }: { conversationId: string }) {
  const { t } = useTranslation()
  const { state } = useConversations()
  const chat =
    state.status === 'ready'
      ? (state.value.find((conversation) => conversation.id === conversationId) ?? null)
      : undefined
  useDocumentTitle(chat?.title ?? t('chat.title'))

  if (chat === null) {
    return (
      <div className="wrap inner">
        <div className="first-row backbar">
          <BackButton fallback={paths.chat} />
        </div>
        <div className="kin-stack">
          <h1 className="h-l">{t('chat.unavailable')}</h1>
          <p className="screen-note">{t('chat.unavailableText')}</p>
          <Link to={paths.chat} className="btn btn-ghost" replace>
            {t('chat.toChats')}
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="wrap inner chat-screen">
      <div className="first-row backbar">
        <BackButton fallback={paths.chat} />
        {chat ? <MuteButton chat={chat} /> : null}
      </div>
      <header className="chat-head">
        {chat ? <ChatTitle chat={chat} /> : <h1 className="h-m">{t('chat.title')}</h1>}
      </header>
      <ChatBody conversationId={conversationId} chat={chat ?? null} />
    </div>
  )
}

/** The group's photo and name, which open its page; a friend's, which open their screen. */
function ChatTitle({ chat }: { chat: Conversation }) {
  const { t } = useTranslation()
  const title = (
    <>
      <ChatBadge chat={chat} />
      <h1 className="h-m chat-head__name">{chat.title}</h1>
    </>
  )
  const to = chat.groupId ? groupPath(chat.groupId) : chat.riderId ? riderPath(chat.riderId) : null
  return to ? (
    <Link
      to={to}
      className="chat-head__who"
      aria-label={`${chat.title}. ${t(chat.groupId ? 'chat.groupPage' : 'chat.friendPage')}`}
    >
      {title}
    </Link>
  ) : (
    <span className="chat-head__who">{title}</span>
  )
}

/** Mute: no notifications from this chat (task 12, part 2); Unmute brings them back. */
function MuteButton({ chat }: { chat: Conversation }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [muted, setMuted] = useState(chat.muted)
  const [busy, setBusy] = useState(false)

  async function toggle() {
    setBusy(true)
    const result = await muteConversation(chat.id, !muted)
    setBusy(false)
    if (!result.ok) return toast(t(`chat.errors.${result.error}`), { icon: 'alert' })
    setMuted(result.value)
    toast(t(result.value ? 'chat.mutedNote' : 'chat.unmutedNote'), { icon: 'check' })
  }

  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm chat-mute"
      aria-pressed={muted}
      disabled={busy || !online}
      onClick={() => void toggle()}
    >
      <Icon name="bell" />
      {t(muted ? 'chat.unmute' : 'chat.mute')}
    </button>
  )
}

function ChatBody({ conversationId, chat }: { conversationId: string; chat: Conversation | null }) {
  const { t } = useTranslation()
  const sheet = useSheet()
  const now = new Date(useLiveNow())
  const chatMessages = useChatMessages(conversationId)
  const { messages, status, hasOlder, loadingOlder, loadOlder, reload } = chatMessages
  const listRef = useRef<HTMLDivElement>(null)
  const seen = useRef<{ first: number | undefined; last: number | undefined; height: number }>({
    first: undefined,
    last: undefined,
    height: 0,
  })
  const nearEnd = useRef(true)
  const { user } = useAuth()
  // Pins and photos, where their switch is on: direct messages, and groups with a warning before a
  // pin (M9b task 5). The database checks it again on sending.
  const group = chat?.kind === 'group'
  const known = chat !== null
  const [extras, setExtras] = useState(false)
  useEffect(() => {
    if (!known) return
    let current = true
    void chatExtras(conversationId).then((result) => {
      if (current) setExtras(result.ok && result.value)
    })
    return () => {
      current = false
    }
  }, [conversationId, known])

  const newest = messages[messages.length - 1]?.id
  const oldest = messages[0]?.id

  // Reading a chat marks it read, also as new messages arrive while it is open.
  useEffect(() => {
    if (status !== 'ready' || document.visibilityState === 'hidden') return
    void markRead(conversationId)
  }, [conversationId, status, newest])

  // Where the chat is scrolled: the screen is the scroll area.
  useEffect(() => {
    const screen = listRef.current?.closest('.screen')
    if (!screen) return
    const onScroll = () => {
      nearEnd.current = screen.scrollHeight - screen.scrollTop - screen.clientHeight < NEAR_END_PX
    }
    screen.addEventListener('scroll', onScroll, { passive: true })
    return () => screen.removeEventListener('scroll', onScroll)
  }, [])

  // The first time at the end; a new message scrolls to it when the rider is at the end or wrote
  // it; older messages loaded above keep what is on screen where it was.
  useLayoutEffect(() => {
    const screen = listRef.current?.closest('.screen')
    if (!screen) return
    const before = seen.current
    seen.current = { first: oldest, last: newest, height: screen.scrollHeight }
    if (newest === undefined) return
    if (before.last === undefined) {
      screen.scrollTop = screen.scrollHeight
      return
    }
    if (oldest !== before.first && newest === before.last) {
      screen.scrollTop += screen.scrollHeight - before.height
      return
    }
    const mine = messages[messages.length - 1]?.mine
    if (newest !== before.last && (nearEnd.current || mine)) {
      screen.scrollTo({ top: screen.scrollHeight, behavior: 'smooth' })
    }
  }, [oldest, newest, messages])

  function openOptions(message: ChatMessage) {
    const canDelete = message.mine || chat?.myRole === 'owner' || chat?.myRole === 'admin'
    sheet.open(<MessageSheet message={message} canDelete={canDelete} onDeleted={reload} />, {
      label: t('chat.actions.title'),
    })
  }

  function shareLocation() {
    const title = t('chat.pin.shareTitle')
    sheet.open(
      <ShareLocationSheet
        conversationId={conversationId}
        name={chat?.title ?? ''}
        group={group}
        onSent={reload}
      />,
      { label: title },
    )
  }

  function choosePhoto(file: File) {
    if (!user) return
    const title = t('chat.photo.title')
    sheet.open(
      <SendPhotoSheet
        conversationId={conversationId}
        riderId={user.id}
        file={file}
        name={chat?.title ?? ''}
        group={group}
        onSent={reload}
      />,
      { label: title },
    )
  }

  function openPhoto(message: ChatMessage) {
    if (!message.photo) return
    const title = message.mine
      ? t('chat.photo.yours')
      : t('chat.photo.from', { name: message.senderName ?? '' })
    sheet.open(<PhotoSheet photo={message.photo} title={title} />, { label: title })
  }

  function openWhy(message: ChatMessage) {
    sheet.open(<RemovalSheet conversationId={conversationId} messageId={message.id} />, {
      label: t('chat.removal.title'),
    })
  }

  return (
    <>
      <div className="chat-body" ref={listRef}>
        {status === 'loading' ? (
          <p className="screen-note" aria-busy="true">
            {t('chat.loadingMessages')}
          </p>
        ) : status === 'error' && messages.length === 0 ? (
          <div className="kin-stack">
            <p className="form-msg" role="alert">
              <Icon name="alert" />
              {t(`chat.errors.${chatMessages.error ?? 'unknown'}`)}
            </p>
            <button type="button" className="btn btn-ghost" onClick={reload}>
              {t('chat.retry')}
            </button>
          </div>
        ) : messages.length === 0 ? (
          <p className="screen-note chat-hello">{t('chat.hello')}</p>
        ) : (
          <>
            {hasOlder ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm chat-older"
                disabled={loadingOlder}
                aria-busy={loadingOlder}
                onClick={loadOlder}
              >
                {t('chat.loadOlder')}
              </button>
            ) : null}
            <MessageList
              messages={messages}
              now={now}
              onOptions={openOptions}
              onWhy={openWhy}
              onOpenPhoto={openPhoto}
            />
          </>
        )}
      </div>
      {chat?.canWrite === false ? (
        // Direct messages off on either side (task 13): readable, closed for writing.
        <p className="screen-note chat-closed">{t('chat.closed')}</p>
      ) : (
        <Composer
          conversationId={conversationId}
          onSent={reload}
          onShareLocation={extras ? shareLocation : undefined}
          onChoosePhoto={extras && user ? choosePhoto : undefined}
        />
      )}
    </>
  )
}
