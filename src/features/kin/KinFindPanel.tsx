import { useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import {
  handleQuery,
  kinSuggestions,
  searchRiders,
  type RiderCard,
  type SearchErrorKey,
} from '../../lib/api/kinRequests'
import { useOnline } from '../../pwa/useOnline'
import { KinCodeForm } from './KinCodeForm'
import { KinInviteCard } from './KinInviteCard'
import { RiderRow } from './RiderRow'

type SearchState =
  | { status: 'idle' }
  | { status: 'searching' }
  | { status: 'done'; query: string; riders: RiderCard[] }
  | { status: 'error'; error: SearchErrorKey }

/**
 * Home › Friends › Find: search by name or @handle (the database decides who can be found),
 * "Riders you've ridden with" when there are any, a typed invite code, and an invite for a rider
 * not on RoadKin yet.
 */
export function KinFindPanel({ onCode }: { onCode: (code: string) => void }) {
  return (
    <>
      <KinSearch />
      <RiddenWith />
      <KinCodeForm onCode={onCode} />
      <KinInviteCard />
    </>
  )
}

function KinSearch() {
  const { t } = useTranslation()
  const online = useOnline()
  const [value, setValue] = useState('')
  const [state, setState] = useState<SearchState>({ status: 'idle' })
  const noteId = useId()
  const errorId = useId()

  async function submit(event: FormEvent) {
    event.preventDefault()
    const query = handleQuery(value)
    if (query.length < 2) {
      setState({ status: 'error', error: 'tooShort' })
      return
    }
    setState({ status: 'searching' })
    const result = await searchRiders(query)
    setState(
      result.ok
        ? { status: 'done', query, riders: result.value }
        : { status: 'error', error: result.error },
    )
  }

  const error =
    state.status === 'error'
      ? state.error === 'network'
        ? t('kin.errors.network')
        : state.error === 'unknown'
          ? t('kin.errors.unknown')
          : t(`kin.find.${state.error}`)
      : null

  return (
    <section className="card kin-card" aria-labelledby="kin-find-title">
      <h2 id="kin-find-title" className="h-m">
        {t('kin.find.title')}
      </h2>
      <form className="form" role="search" onSubmit={(event) => void submit(event)} noValidate>
        <label className="field">
          <Icon name="search" />
          <input
            type="search"
            name="rider-search"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={60}
            enterKeyHint="search"
            placeholder={t('kin.find.placeholder')}
            aria-label={t('kin.find.label')}
            aria-describedby={error ? `${errorId} ${noteId}` : noteId}
            aria-invalid={state.status === 'error' && state.error === 'tooShort'}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        </label>
        <p className="kin-note" id={noteId}>
          {t('kin.find.note')}
        </p>
        {error ? (
          <p className="form-msg" role="alert" id={errorId}>
            <Icon name="alert" />
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          className="btn btn-ghost"
          disabled={!online || state.status === 'searching' || value.trim() === ''}
          aria-busy={state.status === 'searching'}
        >
          {state.status === 'searching' ? t('kin.find.searching') : t('kin.find.submit')}
        </button>
      </form>
      <div aria-live="polite">
        {state.status === 'done' ? (
          state.riders.length === 0 ? (
            <p className="kin-note">{t('kin.find.none')}</p>
          ) : (
            <ul className="kin-list__items" aria-label={t('kin.find.results')}>
              {state.riders.map((rider) => (
                <RiderRow
                  key={rider.id}
                  rider={rider}
                  // Found by their full @handle: the rider's screen may offer Add friend.
                  via={rider.handle === state.query ? rider.handle : undefined}
                />
              ))}
            </ul>
          )
        ) : null}
      </div>
    </section>
  )
}

/** Co-riders of the last 30 days who aren't friends yet; nothing while there are none. */
function RiddenWith() {
  const { t } = useTranslation()
  const [riders, setRiders] = useState<RiderCard[]>([])

  useEffect(() => {
    let current = true
    void kinSuggestions().then((result) => {
      if (current && result.ok) setRiders(result.value)
    })
    return () => {
      current = false
    }
  }, [])

  if (riders.length === 0) return null
  return (
    <section className="kin-list" aria-labelledby="kin-ridden-title">
      <h2 id="kin-ridden-title" className="h-m">
        {t('kin.find.riddenWith')}
      </h2>
      <ul className="kin-list__items">
        {riders.map((rider) => (
          <RiderRow key={rider.id} rider={rider} />
        ))}
      </ul>
    </section>
  )
}
