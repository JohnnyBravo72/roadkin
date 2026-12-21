import { useTranslation } from 'react-i18next'
import { Navigate, useParams } from 'react-router'
import { chatPath, paths } from '../app/paths'
import { useAuth } from '../features/auth/authContext'
import { useConversations } from '../features/chat/useChat'

/**
 * A group's chat by the group (/groups/<id>/chat, M7 task 12): where a moderator's notice about a
 * rider's message opens, since the notice names the group. Goes on to the chat, or to Home › Chat
 * when the rider no longer reads it.
 */
export function GroupChatRedirect() {
  const { t } = useTranslation()
  const { groupId } = useParams()
  const { status } = useAuth()
  const { state } = useConversations(status === 'signedIn')

  if (status === 'signedOut' || state.status === 'error')
    return <Navigate to={paths.chat} replace />
  if (state.status === 'ready') {
    const chat = state.value.find((conversation) => conversation.groupId === groupId)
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
