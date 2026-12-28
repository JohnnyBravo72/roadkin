import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../../components/art/EmptyState'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import {
  answerGroupInvite,
  GROUP_REGIONS,
  type GroupErrorKey,
  type GroupRegion,
  type MyGroup,
} from '../../lib/api/groups'
import { useOnline } from '../../pwa/useOnline'
import { GroupRow } from './GroupRow'
import { joinWayOf } from './groupText'
import { useJoinSheet } from './useJoinSheet'
import { useFindGroups, type Loaded } from './useGroups'
import '../../screens/KinScreen.css'
import './Groups.css'

export function GroupsLoading() {
  const { t } = useTranslation()
  return (
    <p className="screen-note" aria-busy="true">
      {t('groups.loading')}
    </p>
  )
}

export function GroupsFailed({ error, onRetry }: { error: GroupErrorKey; onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="kin-stack">
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t(`groups.errors.${error}`)}
      </p>
      <button type="button" className="btn btn-ghost" onClick={onRetry}>
        {t('groups.retry')}
      </button>
    </div>
  )
}

/** My groups: those the rider is in, then those they asked to join. */
export function MyGroupsPanel({
  state,
  reload,
  onFind,
}: {
  state: Loaded<MyGroup[]>
  reload: () => void
  onFind: () => void
}) {
  const { t } = useTranslation()
  if (state.status === 'loading') return <GroupsLoading />
  if (state.status === 'error') return <GroupsFailed error={state.error} onRetry={reload} />
  const groups = state.value.filter((group) => group.myStatus !== 'invited')
  if (groups.length === 0) {
    return (
      <EmptyState art="sign" text={t('groups.mine.empty')}>
        <button type="button" className="btn btn-ghost" onClick={onFind}>
          <Icon name="search" />
          {t('groups.mine.find')}
        </button>
      </EmptyState>
    )
  }
  return (
    <ul className="kin-list__items">
      {groups.map((group) => (
        <GroupRow key={group.id} group={group} requests={group.openRequests ?? 0} />
      ))}
    </ul>
  )
}

/** Invitations: who sent each, while the rider may see them; Accept opens the join sheet. */
export function InvitesPanel({ state, reload }: { state: Loaded<MyGroup[]>; reload: () => void }) {
  const { t } = useTranslation()
  if (state.status === 'loading') return <GroupsLoading />
  if (state.status === 'error') return <GroupsFailed error={state.error} onRetry={reload} />
  const invites = state.value.filter((group) => group.myStatus === 'invited')
  if (invites.length === 0) return <EmptyState art="sign" text={t('groups.invites.empty')} />
  return (
    <ul className="kin-list__items">
      {invites.map((group) => (
        <InviteRow key={group.id} group={group} onChanged={reload} />
      ))}
    </ul>
  )
}

function InviteRow({ group, onChanged }: { group: MyGroup; onChanged: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const openJoin = useJoinSheet()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  async function decline() {
    setBusy(true)
    setProblem(null)
    const result = await answerGroupInvite(group.id, false)
    setBusy(false)
    if (!result.ok) {
      setProblem(t(`groups.errors.${result.error}`))
      return
    }
    if (result.value.answer === 'declined') toast(t('groups.invites.declined'))
    onChanged()
  }

  return (
    <GroupRow
      group={group}
      detail={
        group.invitedBy?.name
          ? t('groups.invites.by', { name: group.invitedBy.name })
          : t('groups.invites.anonymous')
      }
    >
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy || !online}
        onClick={() => openJoin(group, 'accept', onChanged)}
      >
        {t('groups.invites.accept')}
      </button>
      <button
        type="button"
        className="btn btn-ghost"
        disabled={busy || !online}
        aria-busy={busy}
        onClick={() => void decline()}
      >
        {t('groups.invites.decline')}
      </button>
      {problem ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {problem}
        </p>
      ) : null}
    </GroupRow>
  )
}

/** Find a group: by a part of its name and a region (D71), never by a place. */
/** `onChanged`: the rider joined or asked, so My groups reads again. */
export function FindGroupsPanel({ onChanged }: { onChanged: () => void }) {
  const { t } = useTranslation()
  const id = useId()
  const [typed, setTyped] = useState('')
  const [query, setQuery] = useState('')
  const [region, setRegion] = useState<GroupRegion | null>(null)
  const { state, reload } = useFindGroups(query, region)
  const openJoin = useJoinSheet()

  function search(event: FormEvent) {
    event.preventDefault()
    setQuery(typed.trim())
  }

  const regions: (GroupRegion | null)[] = [null, ...GROUP_REGIONS]

  return (
    <div className="kin-stack">
      <form className="group-find" role="search" onSubmit={search}>
        <label className="visually-hidden" htmlFor={`${id}-q`}>
          {t('groups.find.label')}
        </label>
        <div className="field">
          <Icon name="search" />
          <input
            id={`${id}-q`}
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            maxLength={40}
            placeholder={t('groups.find.placeholder')}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
        <button type="submit" className="btn btn-ghost">
          {t('groups.find.search')}
        </button>
      </form>
      <div className="chips" role="group" aria-label={t('groups.find.regionLabel')}>
        {regions.map((value) => (
          <button
            key={value ?? 'any'}
            type="button"
            className="chip hit"
            aria-pressed={region === value}
            onClick={() => setRegion(value)}
          >
            {value ? t(`groups.regions.${value}`) : t('groups.find.anyRegion')}
          </button>
        ))}
      </div>
      {state.status === 'loading' ? (
        <GroupsLoading />
      ) : state.status === 'error' ? (
        <GroupsFailed error={state.error} onRetry={reload} />
      ) : state.value.length === 0 ? (
        <EmptyState art="sign" text={t('groups.find.empty')} />
      ) : (
        <ul className="kin-list__items">
          {state.value.map((group) => {
            const way = joinWayOf(group)
            return (
              <GroupRow key={group.id} group={group} showMode>
                {way === 'join' || way === 'ask' ? (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() =>
                      openJoin(group, way, () => {
                        reload()
                        onChanged()
                      })
                    }
                  >
                    {t(`groups.find.${way}`)}
                  </button>
                ) : null}
              </GroupRow>
            )
          })}
        </ul>
      )}
    </div>
  )
}
