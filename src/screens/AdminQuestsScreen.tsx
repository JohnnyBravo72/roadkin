import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { adminQuestPath, adminQuestThemePath, paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import type { IconName } from '../components/icons/iconNames'
import { SubScreen } from '../components/screen/SubScreen'
import { StaffOnly } from '../features/admin/StaffOnly'
import { adminQuests, adminQuestThemes, type Quest, type QuestTheme } from '../lib/api/quests'
import '../features/admin/Admin.css'

/** Admin › Quests (M9 task 3): themes, then quests, newest changed first. Admins only. */
export default function AdminQuestsScreen() {
  const { t } = useTranslation()
  return (
    <SubScreen title={t('admin.quests.title')} eyebrow={t('admin.title')} fallback={paths.admin}>
      <StaffOnly adminOnly>
        <QuestLists />
      </StaffOnly>
    </SubScreen>
  )
}

function QuestLists() {
  const { t, i18n } = useTranslation()
  const [themes, setThemes] = useState<QuestTheme[] | null>(null)
  const [quests, setQuests] = useState<Quest[] | null>(null)
  const [failed, setFailed] = useState(false)
  const lang = i18n.language as 'en' | 'lv' | 'ru'

  useEffect(() => {
    let current = true
    void Promise.all([adminQuestThemes(), adminQuests()]).then(([themeList, questList]) => {
      if (!current) return
      setFailed(!themeList.ok || !questList.ok)
      if (themeList.ok) setThemes(themeList.value)
      if (questList.ok) setQuests(questList.value)
    })
    return () => {
      current = false
    }
  }, [])

  if (failed) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t('admin.failed')}
      </p>
    )
  }
  if (!themes || !quests) {
    return (
      <p className="screen-note" aria-busy="true">
        {t('admin.loading')}
      </p>
    )
  }
  return (
    <>
      <section className="admin-section" aria-labelledby="admin-themes">
        <h2 className="h-m" id="admin-themes">
          {t('admin.quests.themes')}
        </h2>
        {themes.length === 0 ? <p className="screen-note">{t('admin.quests.noThemes')}</p> : null}
        {themes.length ? (
          <ul className="card card--flush row-list">
            {themes.map((theme) => (
              <li key={theme.id}>
                <Link to={adminQuestThemePath(theme.id)} className="admin-partner">
                  <b>
                    <Icon name={theme.icon as IconName} /> {theme.name[lang] ?? theme.name.en}
                  </b>
                  <small>
                    {t(`partners.statuses.${theme.status}`)}
                    {theme.testersOnly ? ` · ${t('admin.testersOnly.label')}` : ''}
                  </small>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        <Link to={adminQuestThemePath('new')} className="btn btn-ghost">
          {t('admin.quests.addTheme')}
        </Link>
      </section>
      <section className="admin-section" aria-labelledby="admin-quest-list">
        <h2 className="h-m" id="admin-quest-list">
          {t('admin.quests.title')}
        </h2>
        {quests.length === 0 ? <p className="screen-note">{t('admin.quests.none')}</p> : null}
        {quests.length ? (
          <ul className="card card--flush row-list">
            {quests.map((quest) => (
              <li key={quest.id}>
                <Link to={adminQuestPath(quest.id)} className="admin-partner">
                  <b>{quest.title[lang] ?? quest.title.en ?? t('admin.quests.untitled')}</b>
                  <small>
                    {t(`admin.quests.kinds.${quest.kind}`)} ·{' '}
                    {t(`admin.quests.status.${quest.status}`)}
                    {quest.testersOnly ? ` · ${t('admin.testersOnly.label')}` : ''}
                  </small>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        <Link to={adminQuestPath('new')} className="btn btn-primary">
          {t('admin.quests.add')}
        </Link>
      </section>
    </>
  )
}
