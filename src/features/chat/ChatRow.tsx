import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { chatPath } from '../../app/paths'
import type { Conversation } from '../../lib/api/chat'
import { GroupBadge } from '../groups/GroupRow'
import { lastLine, listTime } from './chatText'
import '../../screens/KinScreen.css'
import '../groups/Groups.css'
import './Chat.css'

/**
 * One chat in Home › Chat (DESIGN.md, Chat): the group's photo or initials, its name, the last
 * line muted, its time in mono, and what is unread as a gold pill (a muted chat says Muted).
 */
export function ChatRow({ chat, now }: { chat: Conversation; now: Date }) {
  const { t, i18n } = useTranslation()
  const line = lastLine(chat, t)
  return (
    <li className="card kin-row chat-row">
      <Link to={chatPath(chat.id)} className="kin-row__who">
        <GroupBadge name={chat.title} photoPath={chat.photoPath} />
        <span className="kin-row__text">
          <b className="kin-row__name">{chat.title}</b>
          {line ? <span className="chat-row__last">{line}</span> : null}
        </span>
        <span className="chat-row__side">
          {chat.last ? (
            <time className="chat-row__time" dateTime={chat.last.at}>
              {listTime(chat.last.at, i18n.language, now)}
            </time>
          ) : null}
          {chat.muted ? (
            <span className="group-tag">{t('chat.muted')}</span>
          ) : chat.unread > 0 ? (
            <span
              className="kin-tabs__count"
              role="img"
              aria-label={t('chat.unread', { count: chat.unread })}
            >
              {chat.unread}
            </span>
          ) : null}
        </span>
      </Link>
    </li>
  )
}
