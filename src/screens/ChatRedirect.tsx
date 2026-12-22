import { useTranslation } from 'react-i18next'
import { Navigate, useParams } from 'react-router'
import { chatPath, paths } from '../app/paths'
import { useAuth } from '../features/auth/authContext'
import { useConversations } from '../features/chat/useChat'

/**
 * A chat by the group or the friend it is with (/groups/<id>/chat, /friends/<id>/chat; M7 tasks 12
 * and 13): where a moderator's notice about a rider's message opens, since the notice names the
 * group or the friend. Goes on to the chat, or to Home › Chat when the rider no longer reads it.
 */
export function ChatRedirect() {
  const { t } = useTranslation()
  const { groupId, riderId } = useParams()
  const { status } = useAuth()
  const { state } = useConversations(status === 'signedIn')

  if (status === 'signedOut' || state.status === 'error')
    return <Navigate to={paths.chat} replace />
  if (state.status === 'ready') {
    const chat = state.value.find((conversation) =>
      groupId ? conversation.groupId === groupId : conversation.riderId === riderId,
    )
    return <Navigate to={chat ? chatPath(chat.id) : paths.chat} replace />
  }
  return (
    <div className="wrap inner">
      <p className="screen-note" aria-busy="true">
        {t('chat.loadingMessages')}
      </p>
    </div>
  )
}
