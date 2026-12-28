import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths } from '../app/paths'
import { BackButton } from '../components/BackButton'
import { Icon } from '../components/icons/Icon'
import { QuietEmpty } from '../components/screen/QuietEmpty'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { ChatRow } from '../features/chat/ChatRow'
import { useConversations } from '../features/chat/useChat'
import { useGroupsOpen } from '../features/groups/useGroups'
import { useLiveNow } from '../features/live/liveContext'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import './KinScreen.css'
import '../features/chat/Chat.css'

/**
 * Home › Chat (/chat, M7 task 12, RK-205; DESIGN.md, Chat): the rider's chats, the latest line
 * first, with what is unread. Every group the rider is in has one. Chat opens with groups: the
 * tester list and 16 or older until the beta (D55).
 */
export function ChatListScreen() {
  const { t } = useTranslation()
  useDocumentTitle(t('chat.title'))
  const { status } = useAuth()
  const open = useGroupsOpen(status === 'signedIn')

  return (
    <div className="wrap inner">
      <div className="first-row backbar">
        <BackButton fallback={paths.home} />
      </div>
      <header className="kin-head">
        <h1 className="h-l">{t('chat.title')}</h1>
      </header>
      {status === 'signedOut' ? (
        <SignInFirst text={t('chat.signInFirst')} />
      ) : status !== 'signedIn' || open === null ? (
        status === 'signedIn' ? (
          <p className="screen-note" aria-busy="true">
            {t('chat.loading')}
          </p>
        ) : null
      ) : open ? (
        <ChatList />
      ) : (
        <p className="screen-note">{t('chat.notYet')}</p>
      )}
    </div>
  )
}

function ChatList() {
  const { t } = useTranslation()
  const { state, reload } = useConversations()
  const now = new Date(useLiveNow())

  if (state.status === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('chat.loading')}
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <div className="kin-stack">
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`chat.errors.${state.error}`)}
        </p>
        <button type="button" className="btn btn-ghost" onClick={reload}>
          {t('chat.retry')}
        </button>
      </div>
    )
  }
  if (state.value.length === 0) {
    return (
      <QuietEmpty icon="chat" text={t('chat.empty')}>
        <Link to={paths.groups} className="btn btn-ghost">
          <Icon name="groups" />
          {t('chat.toGroups')}
        </Link>
      </QuietEmpty>
    )
  }
  return (
    <ul className="kin-list__items">
      {state.value.map((chat) => (
        <ChatRow key={chat.id} chat={chat} now={now} />
      ))}
    </ul>
  )
}
