import { useCallback, useEffect, useState } from 'react'
import {
  findGroups,
  groupMembers,
  groupPage,
  groupsABlockEnds,
  groupsOpenToMe,
  myGroupResets,
  myGroups,
  type Group,
  type GroupABlockEnds,
  type GroupErrorKey,
  type GroupMember,
  type GroupPage,
  type GroupRegion,
  type GroupReset,
  type GroupResult,
  type MyGroup,
} from '../../lib/api/groups'
import { useLastReady } from '../../lib/kept/useKept'
import { nextAnswer, type Answered } from '../live/answered'
import { useInboxVersion } from '../live/liveContext'

export type Loaded<T> =
  { status: 'loading' } | { status: 'ready'; value: T } | { status: 'error'; error: GroupErrorKey }

/**
 * One question to the database, asked again on `reload` and when the rider's inbox changes (a
 * group becoming more open, and from task 8 invites and answers, arrive there). The last good
 * answer stays on screen while the next one comes, and when asking again by itself fails.
 */
function useLoaded<T>(
  question: string | null,
  ask: () => Promise<GroupResult<T>>,
): { state: Loaded<T>; reload: () => void } {
  const [attempt, setAttempt] = useState(0)
  const live = useInboxVersion()
  const [answer, setAnswer] = useState<Answered<Loaded<T>> | null>(null)

  useEffect(() => {
    if (question === null) return
    let current = true
    void ask().then((result) => {
      if (!current) return
      const state: Loaded<T> = result.ok
        ? { status: 'ready', value: result.value }
        : { status: 'error', error: result.error }
      setAnswer((last) => nextAnswer(last, { question: `${question}:${attempt}`, state }))
    })
    return () => {
      current = false
    }
    // `ask` is new on every render; the question says when to ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question, attempt, live])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const state =
    question !== null && answer?.question.startsWith(`${question}:`)
      ? answer.state
      : { status: 'loading' as const }
  // Shown at once when the rider comes back to it; one group's own pages always ask first.
  const kept = question === 'open' || question === 'mine' || question?.startsWith('find:')
  return { state: useLastReady<Loaded<T>>(kept ? `groups:${question}` : null, state), reload }
}

/** Whether groups are open to the rider yet; null while asking, or when signed out. */
export function useGroupsOpen(signedIn: boolean): boolean | null {
  const { state } = useLoaded(signedIn ? 'open' : null, groupsOpenToMe)
  return state.status === 'ready' ? state.value : null
}

export function useMyGroups(enabled = true) {
  return useLoaded<MyGroup[]>(enabled ? 'mine' : null, myGroups)
}

export function useFindGroups(query: string, region: GroupRegion | null) {
  return useLoaded<Group[]>(`find:${region ?? ''}:${query}`, () => findGroups(query, region))
}

export function useGroupPage(groupId: string) {
  return useLoaded<GroupPage | null>(`page:${groupId}`, () => groupPage(groupId))
}

/** Its members, once the rider is one. */
export function useGroupMembers(groupId: string, member: boolean) {
  return useLoaded<GroupMember[]>(member ? `members:${groupId}` : null, () => groupMembers(groupId))
}

/** For the block sheet: the groups a block with this rider ends a place in. */
export function useGroupsABlockEnds(riderId: string) {
  return useLoaded<GroupABlockEnds[]>(`block:${riderId}`, () => groupsABlockEnds(riderId))
}

/** For the owner: a moderator's resets of the group, from the last 30 days (task 9). */
export function useMyGroupResets(groupId: string, owner: boolean) {
  return useLoaded<GroupReset[]>(owner ? `resets:${groupId}` : null, () => myGroupResets(groupId))
}
