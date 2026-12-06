import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import { removeKin, type Kin, type KinErrorKey } from '../../lib/api/kin'
import { useOnline } from '../../pwa/useOnline'
import { Avatar } from '../profile/Avatar'
import { KinMessage } from './KinMessage'
import { useLongDate } from './useLongDate'
import type { MyKinState } from './useMyKin'

interface KinListProps {
  state: MyKinState
  reload: () => void
}

/** Home › Friends: my friends with photo, name, motorcycle and since when; Remove (tap twice). */
export function KinList({ state, reload }: KinListProps) {
  const { t } = useTranslation()

  return (
    <section className="kin-list" aria-labelledby="kin-list-title">
      <h2 id="kin-list-title" className="h-m">
        {t('kin.list.title')}
      </h2>
      {state.status === 'loading' ? (
        <p className="kin-note" aria-busy="true">
          {t('kin.list.loading')}
        </p>
      ) : state.status === 'error' ? (
        <div className="kin-card card">
          <KinMessage error={state.error === 'network' ? 'network' : 'loadFailed'} />
          <button type="button" className="btn btn-ghost" onClick={reload}>
            {t('kin.retry')}
          </button>
        </div>
      ) : state.kin.length === 0 ? (
        <p className="kin-note">{t('kin.list.empty')}</p>
      ) : (
        <ul className="kin-list__items">
          {state.kin.map((kin) => (
            <KinRow key={kin.id} kin={kin} onRemoved={reload} />
          ))}
        </ul>
      )}
    </section>
  )
}

function KinRow({ kin, onRemoved }: { kin: Kin; onRemoved: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const longDate = useLongDate()
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<KinErrorKey | null>(null)
  const name = kin.displayName ?? t('kin.aRider')

  async function remove() {
    if (!armed) {
      setArmed(true)
      return
    }
    setBusy(true)
    setError(null)
    const result = await removeKin(kin.id)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    toast(t('kin.list.removed', { name }))
    onRemoved()
  }

  return (
    <li className="card kin-row">
      <div className="kin-row__who">
        <Avatar path={kin.avatarPath} />
        <div className="kin-row__text">
          <b className="kin-row__name">{name}</b>
          {kin.bikeModel ? (
            <span className="kin-row__bike">
              <Icon name="moto" />
              {kin.bikeModel}
            </span>
          ) : null}
          <span className="kin-row__since">
            {t('kin.list.since', { date: longDate(kin.kinSince) })}
          </span>
        </div>
      </div>
      <button
        type="button"
        className={armed ? 'link-btn kin-row__remove is-armed' : 'link-btn kin-row__remove'}
        disabled={!online || busy}
        aria-label={
          armed ? t('kin.list.removeConfirmLabel', { name }) : t('kin.list.removeLabel', { name })
        }
        onClick={() => void remove()}
        onBlur={() => setArmed(false)}
      >
        {armed ? t('kin.list.removeConfirm') : t('kin.list.remove')}
      </button>
      <KinMessage error={error} />
    </li>
  )
}
