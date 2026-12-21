import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { chatPath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useConversations } from './useChat'
import '../../screens/KinScreen.css'
import './Chat.css'

/**
 * Chat on a group's page, for its members (M7 task 12; DESIGN.md, Groups), with what is unread.
 * Shown only while the database lists the chat for the rider, so a closed group has none.
 */
export function GroupChatButton({ groupId }: { groupId: string }) {
  const { t } = useTranslation()
  const { state } = useConversations()
  const chat =
    state.status === 'ready'
      ? state.value.find((conversation) => conversation.groupId === groupId)
      : undefined
  if (!chat) return null
  return (
    <Link to={chatPath(chat.id)} className="btn btn-ghost group-chat">
      <Icon name="chat" />
      {t('chat.title')}
      {chat.unread > 0 && !chat.muted ? (
        <span
          className="kin-tabs__count"
          role="img"
          aria-label={t('chat.unread', { count: chat.unread })}
        >
          {chat.unread}
        </span>
      ) : null}
    </Link>
  )
}
