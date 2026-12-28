import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { QuietEmpty } from '../../components/screen/QuietEmpty'
import { Link } from 'react-router'
import { kinTabPath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import { removeKin, type Kin, type KinErrorKey } from '../../lib/api/kin'
import { useOnline } from '../../pwa/useOnline'
import { KinMessage } from './KinMessage'
import { RiderRow } from './RiderRow'
import { useLongDate } from './useLongDate'
import type { MyKinState } from './useMyKin'

interface KinListProps {
  state: MyKinState
  reload: () => void
}

/**
 * Home › Friends › My friends: photo, name, motorcycle and since when, each opening the rider's
 * screen; Remove (tap twice).
 */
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
        <QuietEmpty icon="users" text={t('kin.list.empty')}>
          <Link className="btn btn-ghost" to={kinTabPath('find')}>
            <Icon name="search" />
            {t('kin.find.title')}
          </Link>
        </QuietEmpty>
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
    <RiderRow rider={kin} detail={t('kin.list.since', { date: longDate(kin.kinSince) })}>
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
    </RiderRow>
  )
}
