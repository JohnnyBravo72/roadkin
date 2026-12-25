import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { sendPhoto, startPhoto, uploadChatPhoto } from '../../lib/api/chat'
import type { PhotoErrorKey } from '../../lib/image/avatarImage'
import { makeChatPhoto, type ChatPhotoImages } from '../../lib/image/chatImage'
import { useOnline } from '../../pwa/useOnline'
import '../../screens/KinScreen.css'
import './Chat.css'

type State =
  | { step: 'making' }
  | { step: 'ready'; images: ChatPhotoImages; url: string }
  | { step: 'problem'; key: PhotoErrorKey }

/**
 * Send a photo (M9b task 4, D83): the chosen photo is made again on the phone (the right way up,
 * at most 1600 px, no place or camera details) and shown before it is sent. Sending asks the
 * database first (the chat, its switch, 30 photos a day), then uploads the photo and its preview
 * into the rider's own folder, then sends it. A try that stops half way keeps its slot, so trying
 * again doesn't count another photo.
 */
export function SendPhotoSheet({
  conversationId,
  riderId,
  file,
  name,
  group = false,
  onSent,
}: {
  conversationId: string
  riderId: string
  file: File
  /** The friend's name, or the group's (task 5). */
  name: string
  group?: boolean
  onSent: () => void
}) {
  const { t } = useTranslation()
  const sheet = useSheet()
  const online = useOnline()
  const [state, setState] = useState<State>({ step: 'making' })
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const slot = useRef<string | null>(null)

  useEffect(() => {
    let current = true
    let url: string | null = null
    void makeChatPhoto(file).then((made) => {
      if (!current) return
      if (!made.ok) return setState({ step: 'problem', key: made.error })
      url = URL.createObjectURL(made.images.photo.blob)
      setState({ step: 'ready', images: made.images, url })
    })
    return () => {
      current = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [file])

  async function send(images: ChatPhotoImages) {
    setBusy(true)
    setProblem(null)
    if (!slot.current) {
      const started = await startPhoto(conversationId)
      if (!started.ok) {
        setBusy(false)
        return setProblem(t(`chat.errors.${started.error}`))
      }
      slot.current = started.value
    }
    const uploaded = await uploadChatPhoto(riderId, slot.current, images)
    const sent = uploaded.ok
      ? await sendPhoto(slot.current, { width: images.photo.width, height: images.photo.height })
      : uploaded
    setBusy(false)
    if (!sent.ok) {
      // A slot whose 10 minutes are up is gone: the next try asks for a new one.
      if (sent.error === 'photoSlot') slot.current = null
      return setProblem(t(`chat.errors.${sent.error}`))
    }
    sheet.close()
    onSent()
  }

  return (
    <div className="wrap kin-sheet chat-sheet">
      <h2 className="h-m">{t('chat.photo.title')}</h2>
      {state.step === 'making' ? (
        <p className="screen-note" aria-busy="true">
          {t('chat.photo.making')}
        </p>
      ) : state.step === 'problem' ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`profile.errors.${state.key}`)}
        </p>
      ) : (
        <>
          <div
            className="chat-photo-full"
            style={{ aspectRatio: `${state.images.photo.width} / ${state.images.photo.height}` }}
          >
            <img src={state.url} alt={t('chat.photo.chosen')} />
          </div>
          <p className="screen-note">
            {t(group ? 'chat.photo.groupNote' : 'chat.photo.note', { name })}
          </p>
          {problem ? (
            <p className="form-msg" role="alert">
              <Icon name="alert" />
              {problem}
            </p>
          ) : null}
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !online}
            aria-busy={busy}
            onClick={() => void send(state.images)}
          >
            <Icon name="send" />
            {t('chat.photo.send')}
          </button>
        </>
      )}
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => sheet.close()}>
        {t('chat.photo.cancel')}
      </button>
    </div>
  )
}
