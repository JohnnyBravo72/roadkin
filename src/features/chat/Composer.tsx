import { useId, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { MESSAGE_MAX, sendMessage } from '../../lib/api/chat'
import { PHOTO_ACCEPT } from '../../lib/image/avatarImage'
import { useOnline } from '../../pwa/useOnline'
import './Chat.css'

/** The count of characters left shows from here on. */
const SHOW_LEFT = 100

/**
 * The message field and the orange send button, at the bottom where the tab bar would be
 * (DESIGN.md, Chat). Text only, up to 1 000 characters with line breaks. On a keyboard,
 * Ctrl or Cmd with Enter sends; Enter alone starts a new line, as on a phone.
 */
export function Composer({
  conversationId,
  onSent,
  onShareLocation,
  onChoosePhoto,
}: {
  conversationId: string
  onSent: () => void
  /** Share my location (M9b, D83), where pins may be sent. */
  onShareLocation?: () => void
  /** A photo chosen from the camera or the gallery (M9b, D83), where photos may be sent. */
  onChoosePhoto?: (file: File) => void
}) {
  const { t } = useTranslation()
  const online = useOnline()
  const id = useId()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const left = MESSAGE_MAX - text.length

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file && onChoosePhoto) onChoosePhoto(file)
  }
  const empty = text.trim().length === 0

  async function send() {
    if (empty || busy || left < 0) return
    setBusy(true)
    setProblem(null)
    const result = await sendMessage(conversationId, text)
    setBusy(false)
    if (!result.ok) return setProblem(t(`chat.errors.${result.error}`))
    setText('')
    onSent()
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      void send()
    }
  }

  return (
    <form
      className="chat-composer"
      onSubmit={(event) => {
        event.preventDefault()
        void send()
      }}
    >
      {problem ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {problem}
        </p>
      ) : null}
      {left <= SHOW_LEFT ? (
        <p className="chat-composer__left" aria-live="polite">
          {t('chat.charsLeft', { count: Math.max(left, 0) })}
        </p>
      ) : null}
      <div className="chat-composer__row">
        {onShareLocation ? (
          <button
            type="button"
            className="chat-composer__extra"
            aria-label={t('chat.pin.share')}
            disabled={!online}
            onClick={onShareLocation}
          >
            <Icon name="pin" />
          </button>
        ) : null}
        {onChoosePhoto ? (
          <>
            {/* No capture attribute: the phone offers its camera and its gallery. */}
            <input ref={photoInput} type="file" accept={PHOTO_ACCEPT} hidden onChange={choose} />
            <button
              type="button"
              className="chat-composer__extra"
              aria-label={t('chat.photo.choose')}
              disabled={!online}
              onClick={() => photoInput.current?.click()}
            >
              <Icon name="camera" />
            </button>
          </>
        ) : null}
        <label className="visually-hidden" htmlFor={id}>
          {t('chat.field')}
        </label>
        <textarea
          id={id}
          className="chat-composer__field"
          rows={1}
          maxLength={MESSAGE_MAX}
          placeholder={t('chat.field')}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <button
          type="submit"
          className="chat-composer__send"
          aria-label={t('chat.send')}
          disabled={empty || busy || !online}
          aria-busy={busy}
        >
          <Icon name="send" />
        </button>
      </div>
    </form>
  )
}
