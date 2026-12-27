import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../../components/icons/Icon'
import { useToast } from '../../../components/toast/toastContext'
import { setRouteStatus, type Route } from '../../../lib/api/routes'
import { useOnline } from '../../../pwa/useOnline'

/**
 * Publish a draft, archive a published route, or publish an archived one again (M12 task 3): two
 * taps each. The database checks what a published route needs (English and Latvian title, a line).
 */
export function RoutePublish({ route, onChanged }: { route: Route; onChanged: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState<'needs' | 'failed' | null>(null)
  const step =
    route.status === 'draft' ? 'publish' : route.status === 'published' ? 'archive' : 'again'

  async function run() {
    if (!armed) return setArmed(true)
    setBusy(true)
    setArmed(false)
    setAnswer(null)
    const result = await setRouteStatus(route.id, step === 'archive' ? 'archived' : 'published')
    setBusy(false)
    if (!result.ok) return setAnswer('failed')
    if (result.value === 'needs') return setAnswer('needs')
    toast(t(step === 'archive' ? 'admin.routes.archived' : 'admin.routes.published'))
    onChanged()
  }

  return (
    <section className="admin-section" aria-labelledby={`publish-${route.id}`}>
      <h2 className="h-m" id={`publish-${route.id}`}>
        {t(`admin.routes.steps.${step}.title`)}
      </h2>
      <p className="screen-note">{t(`admin.routes.steps.${step}.note`)}</p>
      {answer ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(answer === 'needs' ? 'admin.routes.needs' : 'admin.quests.publishErrors.failed')}
        </p>
      ) : null}
      <button
        type="button"
        className={armed ? 'btn btn-primary is-armed' : 'btn btn-primary'}
        disabled={busy || !online}
        onBlur={() => setArmed(false)}
        onClick={() => void run()}
      >
        {armed ? t('admin.quests.tapAgain') : t(`admin.routes.steps.${step}.button`)}
      </button>
    </section>
  )
}
