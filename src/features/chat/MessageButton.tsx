import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { chatPath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import { canMessage, openDirectChat } from '../../lib/api/chat'
import { useOnline } from '../../pwa/useOnline'
import { useKinVersion } from '../live/liveContext'

/**
 * Message on a friend's screen (M7 task 13, RK-105; DESIGN.md, Friends): opens the chat with them.
 * Shown only while the database says both may write: friends, no block, Direct messages on for
 * both, and chat open to both. Otherwise it simply isn't there.
 */
export function MessageButton({ riderId }: { riderId: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const online = useOnline()
  const live = useKinVersion()
  const [answer, setAnswer] = useState<{ riderId: string; can: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let current = true
    void canMessage(riderId).then((result) => {
      if (current) setAnswer({ riderId, can: result.ok && result.value })
    })
    return () => {
      current = false
    }
  }, [riderId, live])

  if (answer?.riderId !== riderId || !answer.can) return null

  async function open() {
    setBusy(true)
    const result = await openDirectChat(riderId)
    setBusy(false)
    if (!result.ok) return toast(t(`chat.errors.${result.error}`), { icon: 'alert' })
    navigate(chatPath(result.value))
  }

  return (
    <button
      type="button"
      className="btn btn-ghost"
      disabled={busy || !online}
      aria-busy={busy}
      onClick={() => void open()}
    >
      <Icon name="chat" />
      {t('chat.message')}
    </button>
  )
}
