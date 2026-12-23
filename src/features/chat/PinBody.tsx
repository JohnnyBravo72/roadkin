import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import type { ChatMessage } from '../../lib/api/chat'
import { directionsHere } from '../rideOut/directions'
import { messageTime } from './chatText'

/**
 * A location pin in the chat (M9b task 2, D83): while it is shown, the place's accuracy, until
 * when, and Directions in the phone's maps app (others' pins); after 3 hours, once the chat ended
 * or its sender left the group, only that a location was shared. The place never leaves the
 * phone but through Directions, by the reader's tap.
 */
export function PinBody({ message, now }: { message: ChatMessage; now: Date }) {
  const { t, i18n } = useTranslation()
  const pin = message.pin
  if (!pin || new Date(pin.until).getTime() <= now.getTime()) {
    return (
      <p className="chat-msg__body chat-msg__body--deleted chat-pin__line">
        <Icon name="pin" />
        {t('chat.pin.expired')}
      </p>
    )
  }
  const directions = directionsHere([pin.lng, pin.lat], message.senderName ?? '')
  // A web link opens beside the app; a geo: link hands over to the maps app.
  const beside = directions.startsWith('https:')
    ? { target: '_blank', rel: 'noopener noreferrer' }
    : {}
  return (
    <div className="chat-pin">
      <p className="chat-msg__body chat-pin__line">
        <Icon name="pin" />
        <b>{t('chat.pin.title')}</b>
      </p>
      <p className="chat-pin__note">
        {t('chat.pin.within', { count: pin.accuracy })}
        <br />
        {t('chat.pin.until', { time: messageTime(pin.until, i18n.language) })}
      </p>
      {message.mine ? null : (
        <a className="btn btn-ghost btn-sm chat-pin__go" href={directions} {...beside}>
          <Icon name="route" />
          {t('chat.pin.directions')}
        </a>
      )}
    </div>
  )
}
