import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import type { ChatMessage } from '../../lib/api/chat'
import { dayLabel, messageTime, newDay } from './chatText'
import { PhotoBody } from './PhotoBody'
import { PinBody } from './PinBody'
import { useLongPress } from './useLongPress'
import './Chat.css'

/**
 * A chat's messages, oldest first (DESIGN.md, Chat): the rider's own on the right, others' on the
 * left with the name on the first of a run; the day between days; a deleted message keeps its
 * place, muted, and says when a moderator removed it; its writer can ask why (task 12, part 3).
 * A long press, or the options button for keyboards and screen readers, opens a message's options.
 */
export function MessageList({
  messages,
  now,
  onOptions,
  onWhy,
  onOpenPhoto,
}: {
  messages: readonly ChatMessage[]
  now: Date
  onOptions: (message: ChatMessage) => void
  /** The writer's own message a moderator removed: why, and a review. */
  onWhy: (message: ChatMessage) => void
  /** A photo's preview tapped: the photo itself (M9b, D83). */
  onOpenPhoto: (message: ChatMessage) => void
}) {
  const { t, i18n } = useTranslation()
  return (
    <ol className="chat-messages">
      {messages.map((message, index) => {
        const before = messages[index - 1]
        const day = newDay(before?.at, message.at)
        const first = day || before?.senderId !== message.senderId
        return (
          <Fragment key={message.id}>
            {day ? (
              <li className="chat-day">
                <span>{dayLabel(message.at, t, i18n.language, now)}</span>
              </li>
            ) : null}
            <Message
              message={message}
              first={first}
              now={now}
              onOptions={onOptions}
              onWhy={onWhy}
              onOpenPhoto={onOpenPhoto}
            />
          </Fragment>
        )
      })}
    </ol>
  )
}

function Message({
  message,
  first,
  now,
  onOptions,
  onWhy,
  onOpenPhoto,
}: {
  message: ChatMessage
  first: boolean
  now: Date
  onOptions: (message: ChatMessage) => void
  onWhy: (message: ChatMessage) => void
  onOpenPhoto: (message: ChatMessage) => void
}) {
  const { t, i18n } = useTranslation()
  // A pin or a photo has no text: it is deleted when the database says who deleted it.
  const deleted = message.kind === 'text' ? message.body === null : message.deletedBy !== null
  const removed = deleted && message.deletedBy === 'moderator'
  const press = useLongPress(() => onOptions(message))
  const classes = [
    'chat-msg',
    message.mine ? 'chat-msg--mine' : 'chat-msg--theirs',
    first && 'chat-msg--first',
    deleted && 'chat-msg--deleted',
  ]
  const name = message.mine ? t('chat.you') : (message.senderName ?? '')
  return (
    <li className={classes.filter(Boolean).join(' ')}>
      {first && !message.mine ? <span className="chat-msg__name">{name}</span> : null}
      <div className="chat-msg__bubble" {...(deleted ? {} : press)}>
        {/* Who wrote it, for screen readers, where the name isn't shown. */}
        {first && !message.mine ? null : <span className="visually-hidden">{name}: </span>}
        {deleted ? (
          <p className="chat-msg__body chat-msg__body--deleted">
            {t(removed ? 'chat.removedByModerator' : 'chat.deleted')}
          </p>
        ) : message.kind === 'pin' ? (
          <PinBody message={message} now={now} />
        ) : message.kind === 'photo' ? (
          <PhotoBody message={message} onOpen={onOpenPhoto} />
        ) : (
          <p className="chat-msg__body">{message.body}</p>
        )}
        <time className="chat-msg__time" dateTime={message.at}>
          {messageTime(message.at, i18n.language)}
        </time>
      </div>
      {removed && message.mine ? (
        <button
          type="button"
          className="btn btn-ghost btn-sm chat-msg__why"
          onClick={() => onWhy(message)}
        >
          {t('chat.removal.open')}
        </button>
      ) : null}
      {deleted ? null : (
        <button
          type="button"
          className="chat-msg__more"
          aria-label={t('chat.actions.more')}
          onClick={() => onOptions(message)}
        >
          <span aria-hidden="true">⋯</span>
        </button>
      )}
    </li>
  )
}
