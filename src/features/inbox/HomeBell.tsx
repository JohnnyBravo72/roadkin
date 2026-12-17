import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import './Inbox.css'
import { useUnreadInbox } from './useInbox'

/** Home's bell (RK-212, DESIGN.md §4): opens the inbox; a gold dot with the unread count. */
export function HomeBell() {
  const { t } = useTranslation()
  const unread = useUnreadInbox()

  return (
    <Link
      to={paths.inbox}
      className="home-bell"
      aria-label={
        unread > 0
          ? `${t('inbox.title')}, ${t('inbox.unread', { count: unread })}`
          : t('inbox.title')
      }
    >
      <Icon name="bell" />
      {unread > 0 ? (
        <span className="home-bell__count" aria-hidden="true">
          {unread > 99 ? '99+' : unread}
        </span>
      ) : null}
    </Link>
  )
}
