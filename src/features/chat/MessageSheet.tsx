import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { useToast } from '../../components/toast/toastContext'
import { deleteMessage, reportMessage, type ChatMessage } from '../../lib/api/chat'
import { useOnline } from '../../pwa/useOnline'
import { ReportSheet } from '../report/ReportSheet'
import '../../screens/KinScreen.css'
import './Chat.css'

/**
 * A message's options (DESIGN.md, Chat): Copy; Delete for the sender, and for the group's owner
 * and admins on any message (a second tap says everyone will see "Message deleted"); Report on
 * others' messages, which says what the moderators will see.
 */
export function MessageSheet({
  message,
  canDelete,
  onDeleted,
}: {
  message: ChatMessage
  canDelete: boolean
  onDeleted: () => void
}) {
  const { t } = useTranslation()
  const sheet = useSheet()
  const toast = useToast()
  const online = useOnline()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.body ?? '')
      sheet.close()
      toast(t('chat.actions.copied'), { icon: 'check' })
    } catch {
      setProblem(t('chat.errors.unknown'))
    }
  }

  async function remove() {
    setBusy(true)
    setProblem(null)
    const result = await deleteMessage(message.id)
    setBusy(false)
    if (!result.ok) return setProblem(t(`chat.errors.${result.error}`))
    sheet.close()
    toast(t(result.value === 'deleted' ? 'chat.actions.deletedNote' : 'chat.actions.gone'), {
      icon: 'check',
    })
    onDeleted()
  }

  function report() {
    const title = t('chat.reportTitle')
    sheet.open(
      <ReportSheet
        title={title}
        about={t('chat.reportAbout')}
        send={(reason, note) => reportMessage(message.id, reason, note)}
      />,
      { label: title },
    )
  }

  return (
    <div className="wrap kin-sheet chat-sheet">
      <h2 className="h-m">{t('chat.actions.title')}</h2>
      <p className="chat-sheet__quote">
        {message.kind === 'pin'
          ? t('chat.pin.shared')
          : message.kind === 'photo'
            ? t('chat.photo.shared')
            : message.body}
      </p>
      {problem ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {problem}
        </p>
      ) : null}
      {confirm ? (
        <>
          <p className="kin-note">{t('chat.actions.deleteText')}</p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !online}
            aria-busy={busy}
            onClick={() => void remove()}
          >
            <Icon name="trash" />
            {t('chat.actions.deleteConfirm')}
          </button>
        </>
      ) : (
        <>
          {message.kind !== 'text' ? null : (
            <button type="button" className="btn btn-ghost" onClick={() => void copy()}>
              <Icon name="copy" />
              {t('chat.actions.copy')}
            </button>
          )}
          {canDelete ? (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!online}
              onClick={() => setConfirm(true)}
            >
              <Icon name="trash" />
              {t('chat.actions.delete')}
            </button>
          ) : null}
          {!message.mine ? (
            <button type="button" className="btn btn-ghost" disabled={!online} onClick={report}>
              <Icon name="flag" />
              {t('chat.actions.report')}
            </button>
          ) : null}
        </>
      )}
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={sheet.close}>
        {t('chat.actions.cancel')}
      </button>
    </div>
  )
}
