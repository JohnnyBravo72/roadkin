import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import type { ChatMessage } from '../../lib/api/chat'
import { useChatPhoto } from './useChatPhoto'

/**
 * A photo in the chat (M9b task 4, D83): its preview, in the photo's own shape from the first
 * frame; a tap opens the photo itself. Loaded with the rider's session, so only whoever may read
 * the message sees it.
 */
export function PhotoBody({
  message,
  onOpen,
}: {
  message: ChatMessage
  onOpen: (message: ChatMessage) => void
}) {
  const { t } = useTranslation()
  const photo = message.photo
  const preview = useChatPhoto(photo?.previewPath ?? null)
  if (!photo) {
    return (
      <p className="chat-msg__body chat-msg__body--deleted chat-pin__line">
        <Icon name="camera" />
        {t('chat.photo.shared')}
      </p>
    )
  }
  return (
    <button
      type="button"
      className="chat-photo"
      style={{ aspectRatio: `${photo.width} / ${photo.height}` }}
      aria-label={t('chat.photo.open')}
      onClick={() => onOpen(message)}
    >
      {preview.url ? (
        <img src={preview.url} alt="" />
      ) : preview.failed ? (
        <span className="chat-photo__wait">{t('chat.photo.failed')}</span>
      ) : (
        <span className="chat-photo__wait" aria-hidden="true" />
      )}
    </button>
  )
}
