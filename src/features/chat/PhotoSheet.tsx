import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import type { ChatPhoto } from '../../lib/api/chat'
import { useChatPhoto } from './useChatPhoto'
import './Chat.css'

/**
 * A chat photo itself, opened from its preview (M9b task 4, D83): the preview at once, the photo
 * in its place once loaded, whole and never cropped.
 */
export function PhotoSheet({ photo, title }: { photo: ChatPhoto; title: string }) {
  const { t } = useTranslation()
  const full = useChatPhoto(photo.path)
  const preview = useChatPhoto(photo.previewPath)
  const url = full.url ?? preview.url
  return (
    <div className="wrap kin-sheet chat-sheet">
      <h2 className="h-m">{title}</h2>
      <div className="chat-photo-full" style={{ aspectRatio: `${photo.width} / ${photo.height}` }}>
        {url ? <img src={url} alt={title} /> : null}
      </div>
      {full.failed ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('chat.photo.failed')}
        </p>
      ) : full.url ? null : (
        <p className="screen-note" aria-busy="true">
          {t('chat.photo.loading')}
        </p>
      )}
    </div>
  )
}
