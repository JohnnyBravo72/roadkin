import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { reportedPhoto, reportedPhotoUrl } from '../../lib/api/moderation'

type State =
  | { step: 'loading' }
  | { step: 'none' }
  | { step: 'failed' }
  | { step: 'ready'; path: string; preview: string; full: string | null }

/**
 * The photo a report holds (M9b task 6, D83): its preview, and the photo itself on request. Only a
 * moderator with the second factor gets it, and never for a report about themselves; once the
 * report goes, so does the photo.
 */
export function ReportedPhoto({ reportId }: { reportId: string }) {
  const { t } = useTranslation()
  const [state, setState] = useState<State>({ step: 'loading' })

  useEffect(() => {
    let current = true
    void reportedPhoto(reportId).then(async (result) => {
      if (!current) return
      if (!result.ok) return setState({ step: 'failed' })
      if (!result.value) return setState({ step: 'none' })
      const preview = await reportedPhotoUrl(result.value.previewPath)
      if (!current) return
      setState(
        preview
          ? { step: 'ready', path: result.value.path, preview, full: null }
          : { step: 'failed' },
      )
    })
    return () => {
      current = false
    }
  }, [reportId])

  async function larger(path: string) {
    const full = await reportedPhotoUrl(path)
    setState((now) => (now.step === 'ready' ? { ...now, full } : now))
  }

  if (state.step === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('admin.loading')}
      </p>
    )
  }
  if (state.step === 'none') return <p className="mod-card__line">{t('admin.queue.photoGone')}</p>
  if (state.step === 'failed') {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t('admin.failed')}
      </p>
    )
  }
  return (
    <>
      <img
        className="mod-photo"
        src={state.full ?? state.preview}
        alt={t('admin.queue.photoAlt')}
      />
      {state.full ? null : (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => void larger(state.path)}
        >
          {t('admin.queue.photoLarger')}
        </button>
      )}
    </>
  )
}
