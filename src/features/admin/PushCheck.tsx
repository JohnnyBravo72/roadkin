import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { myPushPhones } from '../../lib/api/push'

/**
 * Warns staff when none of their phones gets notifications, as new reports would then reach no one's
 * phone (RK-206; the project owner's moderator check of 22–23 Dec 2026). Nothing when one does.
 */
export function PushCheck() {
  const { t } = useTranslation()
  const [phones, setPhones] = useState<number | null>(null)

  useEffect(() => {
    let current = true
    void myPushPhones().then((result) => {
      if (current && result.ok) setPhones(result.value)
    })
    return () => {
      current = false
    }
  }, [])

  if (phones !== 0) return null
  return (
    <section className="admin-section" aria-label={t('admin.push.label')}>
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t('admin.push.none')}
      </p>
      <Link className="btn btn-ghost" to={paths.notifications}>
        {t('admin.push.open')}
      </Link>
    </section>
  )
}
