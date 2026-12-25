import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { openCheckinPhoto, openReportedPhoto } from '../../lib/api/moderation'
import { useOnline } from '../../pwa/useOnline'

type State =
  | { step: 'closed' }
  | { step: 'opening' }
  | { step: 'open'; url: string }
  | { step: 'none' }
  | { step: 'failed' }

/**
 * The photo a report holds (M9b task 6, D83), opened only when the moderator asks: each opening is
 * in the audit log, and the photo comes through a link valid for 60 seconds. It is kept on this
 * phone only while it is shown, never in the app's offline cache.
 */
export function ReportedPhoto(
  props: { reportId: string; checkinId?: never } | { checkinId: string; reportId?: never },
) {
  const { t } = useTranslation()
  const online = useOnline()
  const [state, setState] = useState<State>({ step: 'closed' })

  // The photo's address goes when it is closed or the card leaves the screen.
  const shown = state.step === 'open' ? state.url : null
  useEffect(() => {
    if (!shown) return
    return () => URL.revokeObjectURL(shown)
  }, [shown])

  async function open() {
    setState({ step: 'opening' })
    // A report's photo, or a flagged check-in's for its review (M10 task 5).
    const opened = props.reportId
      ? await openReportedPhoto(props.reportId)
      : await openCheckinPhoto(props.checkinId as string)
    if (opened.ok) return setState({ step: 'open', url: opened.url })
    setState({ step: opened.error === 'none' ? 'none' : 'failed' })
  }

  if (state.step === 'open') {
    return (
      <>
        <img className="mod-photo" src={state.url} alt={t('admin.queue.photoAlt')} />
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setState({ step: 'closed' })}
        >
          {t('admin.queue.photoClose')}
        </button>
      </>
    )
  }
  if (state.step === 'none') return <p className="mod-card__line">{t('admin.queue.photoGone')}</p>
  return (
    <>
      <p className="mod-card__line">{t('admin.queue.photoNote')}</p>
      {state.step === 'failed' ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('admin.failed')}
        </p>
      ) : null}
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        disabled={state.step === 'opening' || !online}
        aria-busy={state.step === 'opening'}
        onClick={() => void open()}
      >
        <Icon name="eye" />
        {t('admin.queue.photoOpen')}
      </button>
    </>
  )
}
