import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { adminRoutePath } from '../../../app/paths'
import { Icon } from '../../../components/icons/Icon'
import { useToast } from '../../../components/toast/toastContext'
import type { Quest } from '../../../lib/api/quests'
import { routeFromQuest, routeOfQuest, type Route } from '../../../lib/api/routes'
import { useOnline } from '../../../pwa/useOnline'

/**
 * The quest editor makes routes too (M12 task 3): a quest's route in the library, or a button that
 * makes a draft one from the quest (the same line, texts and learner flag; its page will offer the
 * quest's friend challenge).
 */
export function QuestLibraryRoute({ quest }: { quest: Quest }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const navigate = useNavigate()
  const [route, setRoute] = useState<Pick<Route, 'id' | 'title' | 'status'> | null | undefined>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const lang = i18n.language as 'en' | 'lv' | 'ru'

  useEffect(() => {
    let current = true
    void routeOfQuest(quest.id).then((result) => {
      if (current) setRoute(result.ok ? result.value : undefined)
    })
    return () => {
      current = false
    }
  }, [quest.id])

  async function make() {
    setBusy(true)
    setFailed(false)
    const result = await routeFromQuest(quest.id)
    setBusy(false)
    if (!result.ok) return setFailed(true)
    toast(t('admin.routes.made'))
    void navigate(adminRoutePath(result.value))
  }

  return (
    <section className="admin-section" aria-labelledby={`library-${quest.id}`}>
      <h2 className="h-m" id={`library-${quest.id}`}>
        {t('admin.routes.libraryTitle')}
      </h2>
      {route ? (
        <ul className="card card--flush row-list">
          <li>
            <Link to={adminRoutePath(route.id)} className="admin-partner">
              <b>{route.title[lang] ?? route.title.en ?? t('admin.quests.untitled')}</b>
              <small>{t(`admin.routes.status.${route.status}`)}</small>
            </Link>
          </li>
        </ul>
      ) : null}
      {route === null ? (
        <>
          <p className="screen-note">
            {t(quest.routeLine ? 'admin.routes.libraryNote' : 'admin.routes.libraryNeedsLine')}
          </p>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy || !online || !quest.routeLine}
            onClick={() => void make()}
          >
            {t('admin.routes.make')}
          </button>
        </>
      ) : null}
      {failed ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('admin.quests.errors.failed')}
        </p>
      ) : null}
    </section>
  )
}
