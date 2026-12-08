import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { bikePath } from '../app/paths'
import { useGoBack } from '../app/useGoBack'
import { BackButton } from '../components/BackButton'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { GarageMessage } from '../features/garage/GarageMessage'
import { ServiceItemForm } from '../features/garage/ServiceItemForm'
import { useServiceItem } from '../features/garage/useGarage'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import '../features/garage/Garage.css'
import './ProfileScreen.css'

/** Add a service item (/garage/<bike>/service/new) or edit one (/garage/<bike>/service/<id>). */
export function ServiceItemScreen() {
  const { t } = useTranslation()
  const { bikeId = '', itemId } = useParams()
  const title = itemId ? t('garage.service.form.editTitle') : t('garage.service.form.newTitle')
  useDocumentTitle(title)
  const { status } = useAuth()
  // Saved or deleted: back to the bike, which loads its service again.
  const goBack = useGoBack(bikePath(bikeId))

  return (
    <div className="wrap inner">
      <div className="first-row backbar">
        <BackButton fallback={bikePath(bikeId)} />
      </div>
      <header className="profile-head">
        <span className="eyebrow">{t('garage.service.title')}</span>
        <h1 className="h-l">{title}</h1>
      </header>
      {status === 'signedIn' ? (
        itemId ? (
          <EditItem bikeId={bikeId} itemId={itemId} onDone={goBack} />
        ) : (
          <ServiceItemForm bikeId={bikeId} onDone={goBack} />
        )
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('garage.signInFirst')} />
      ) : null}
    </div>
  )
}

function EditItem({
  bikeId,
  itemId,
  onDone,
}: {
  bikeId: string
  itemId: string
  onDone: () => void
}) {
  const { t } = useTranslation()
  const { state, reload } = useServiceItem(itemId)

  if (state.status === 'loading') {
    return (
      <p className="profile-note" aria-busy="true">
        {t('garage.service.loading')}
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <div className="profile-form__save">
        <GarageMessage error={state.error === 'notFound' ? 'itemNotFound' : state.error} />
        {state.error === 'notFound' ? null : (
          <button type="button" className="btn btn-ghost" onClick={reload}>
            {t('garage.retry')}
          </button>
        )}
      </div>
    )
  }
  return <ServiceItemForm bikeId={bikeId} item={state.value} onDone={onDone} />
}
