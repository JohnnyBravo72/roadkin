import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'
import { uploadedFile } from './profileMock'

/**
 * Groups (M7 task 7) answered inside the test like the database's functions. Who may see what,
 * and that a declined or banned rider's request still looks open, is the database's rule
 * (supabase/tests/groups*.test.sql); this keeps just enough state for the screens. `groups` are
 * the rider's own (member, invited, requested) and `listed` the groups Find may answer; a group
 * may be in both. Every call is recorded. Register after mockSupabaseAuth.
 */
export interface GroupRow {
  id: string
  name: string
  description: string | null
  region: string
  members: number
  join_mode: 'anyone' | 'ask' | 'invite'
  pending_join_mode: 'anyone' | 'ask' | null
  pending_from: string | null
  status: 'active' | 'closed'
  closed_reason: string | null
  my_status: 'member' | 'invited' | 'requested' | null
  my_role: 'owner' | 'admin' | 'member' | null
  invited_by: string | null
  invited_by_name: string | null
  ask_again_at: string | null
  /** For an owner or admin: requests waiting (my_groups). */
  open_requests: number | null
  photo_path: string | null
}

export interface MemberRow {
  rider_id: string
  display_name: string | null
  handle: string | null
  avatar_path: string | null
  role: 'owner' | 'admin' | 'member'
  status: 'member' | 'invited' | 'requested'
  joined_at: string | null
  asked_at: string | null
}

export interface GroupsServer {
  open: boolean
  groups: GroupRow[]
  listed: GroupRow[]
  members: Record<string, MemberRow[]>
  /** What the next call of a function answers instead (its error message, for create_group). */
  next: Partial<Record<string, unknown>>
  calls: { fn: string; body: Record<string, unknown> }[]
  /** Files in the group-photos bucket, by name. */
  photos: Map<string, { bytes: Buffer; contentType: string }>
  /** A moderator's resets, by group: what the owner reads (my_group_resets). */
  resets: Record<string, ResetSeen[]>
}

export interface ResetSeen {
  id: string
  part: 'name' | 'description' | 'photo'
  reason: string
  created_at: string
  review_asked_at: string | null
  review_answer: 'kept' | 'restored' | null
}

export function groupRow(extra: Partial<GroupRow> & Pick<GroupRow, 'id' | 'name'>): GroupRow {
  return {
    description: null,
    region: 'vidzeme',
    members: 3,
    join_mode: 'ask',
    pending_join_mode: null,
    pending_from: null,
    status: 'active',
    closed_reason: null,
    my_status: null,
    my_role: null,
    invited_by: null,
    invited_by_name: null,
    ask_again_at: null,
    open_requests: null,
    photo_path: null,
    ...extra,
  }
}

export function memberRow(extra: Partial<MemberRow> & Pick<MemberRow, 'rider_id'>): MemberRow {
  return {
    display_name: 'A rider',
    handle: null,
    avatar_path: null,
    role: 'member',
    status: 'member',
    joined_at: '2026-12-10T10:00:00Z',
    asked_at: null,
    ...extra,
  }
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

const FUNCTIONS = [
  'groups_open_to_me',
  'my_groups',
  'find_groups',
  'group_page',
  'group_member_list',
  'create_group',
  'join_group',
  'ask_to_join',
  'answer_group_invite',
  'leave_group',
  'report_group',
  'answer_join_request',
  'invite_to_group',
  'remove_from_group',
  'set_group_role',
  'hand_over_group',
  'set_join_mode',
  'edit_group',
  'set_group_photo',
  'my_group_resets',
  'ask_group_reset_review',
]

export async function mockGroupsServer(
  page: Page,
  init: Partial<Omit<GroupsServer, 'calls' | 'next' | 'photos'>> = {},
): Promise<GroupsServer> {
  const server: GroupsServer = {
    open: init.open ?? true,
    groups: init.groups ?? [],
    listed: init.listed ?? [],
    members: init.members ?? {},
    next: {},
    calls: [],
    photos: new Map(),
    resets: init.resets ?? {},
  }
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({
      status,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })
  const mine = (id: unknown) => server.groups.find((group) => group.id === id)
  const any = (id: unknown) => mine(id) ?? server.listed.find((group) => group.id === id)
  const set = (id: unknown, change: Partial<GroupRow>) => {
    const group = any(id)
    if (!group) return
    Object.assign(group, change)
    if (!mine(id)) server.groups.push(group)
  }

  await page.route(new RegExp(`/rest/v1/rpc/(${FUNCTIONS.join('|')})$`), (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const fn = new URL(request.url()).pathname.replace('/rest/v1/rpc/', '')
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>
    server.calls.push({ fn, body })

    if (fn in server.next) {
      const value = server.next[fn]
      delete server.next[fn]
      if (fn === 'create_group') {
        return json(route, { code: '22023', message: value, details: null, hint: null }, 400)
      }
      return json(route, value)
    }

    switch (fn) {
      case 'groups_open_to_me':
        return json(route, server.open)
      case 'my_groups':
        return json(
          route,
          server.groups.filter((group) => group.my_status !== null),
        )
      case 'find_groups': {
        const query = String(body.query ?? '').toLowerCase()
        return json(
          route,
          server.listed.filter(
            (group) =>
              group.name.toLowerCase().includes(query) &&
              (body.in_region === undefined || group.region === body.in_region),
          ),
        )
      }
      case 'group_page': {
        const group = any(body.group_id)
        return json(route, group ? [group] : [])
      }
      case 'group_member_list':
        return json(route, server.members[String(body.group_id)] ?? [])
      case 'create_group': {
        const id = `g-new-${server.groups.length + 1}`
        server.groups.push(
          groupRow({
            id,
            name: String(body.name),
            description: (body.description as string) || null,
            region: String(body.region),
            join_mode: body.join_mode as GroupRow['join_mode'],
            members: 1,
            my_status: 'member',
            my_role: 'owner',
          }),
        )
        return json(route, id)
      }
      case 'join_group':
        set(body.group_id, { my_status: 'member', my_role: 'member' })
        return json(route, 'joined')
      case 'ask_to_join':
        set(body.group_id, { my_status: 'requested' })
        return json(route, [{ result: 'requested', ask_again_at: null }])
      case 'answer_group_invite':
        if (body.accept) {
          set(body.group_id, { my_status: 'member', my_role: 'member' })
          return json(route, 'joined')
        }
        server.groups = server.groups.filter((group) => group.id !== body.group_id)
        return json(route, 'declined')
      case 'leave_group': {
        const group = mine(body.group_id)
        if (group?.my_status === 'requested') {
          const at = new Date(Date.now() + 25 * 86_400_000).toISOString()
          Object.assign(group, { my_status: null, ask_again_at: at })
          return json(route, [{ result: 'withdrawn', ask_again_at: at }])
        }
        server.groups = server.groups.filter((one) => one.id !== body.group_id)
        return json(route, [{ result: 'left', ask_again_at: null }])
      }
      case 'report_group':
        return json(route, 'sent')
      // Owners and admins (task 8): the member list changes as the database's would.
      case 'answer_join_request': {
        const list = server.members[String(body.group_id)] ?? []
        const rider = list.find((one) => one.rider_id === body.rider && one.status === 'requested')
        if (!rider) return json(route, 'not_pending')
        if (!body.accept) {
          server.members[String(body.group_id)] = list.filter((one) => one !== rider)
          return json(route, 'declined')
        }
        Object.assign(rider, {
          status: 'member',
          joined_at: new Date().toISOString(),
          asked_at: null,
        })
        return json(route, 'joined')
      }
      case 'invite_to_group': {
        const list = (server.members[String(body.group_id)] ??= [])
        list.push(memberRow({ rider_id: String(body.rider), status: 'invited', joined_at: null }))
        return json(route, 'invited')
      }
      case 'remove_from_group': {
        const list = server.members[String(body.group_id)] ?? []
        server.members[String(body.group_id)] = list.filter((one) => one.rider_id !== body.rider)
        return json(route, body.ban ? 'banned' : 'removed')
      }
      case 'set_group_role': {
        const rider = (server.members[String(body.group_id)] ?? []).find(
          (one) => one.rider_id === body.rider,
        )
        if (rider) rider.role = body.role as MemberRow['role']
        return json(route, 'done')
      }
      case 'hand_over_group':
        return json(route, 'done')
      case 'edit_group': {
        const group = any(body.group_id)
        if (group) Object.assign(group, { name: body.name, description: body.description || null })
        return json(route, 'done')
      }
      case 'my_group_resets':
        return json(route, server.resets[String(body.group_id)] ?? [])
      case 'ask_group_reset_review': {
        const reset = Object.values(server.resets)
          .flat()
          .find((one) => one.id === body.reset)
        if (!reset) return json(route, 'none')
        if (reset.review_asked_at) return json(route, 'already')
        reset.review_asked_at = new Date().toISOString()
        return json(route, 'sent')
      }
      case 'set_group_photo': {
        const group = any(body.group_id)
        const path = (body.path as string | undefined) ?? null
        if (path && !server.photos.has(path)) {
          return json(
            route,
            { code: '22023', message: 'group.photo', details: null, hint: null },
            400,
          )
        }
        if (group) group.photo_path = path
        return json(route, 'done')
      }
      case 'set_join_mode': {
        const group = any(body.group_id)
        const rank = { invite: 0, ask: 1, anyone: 2 }
        const mode = body.join_mode as GroupRow['join_mode']
        if (!group) return json(route, [])
        if (rank[mode] <= rank[group.join_mode]) {
          Object.assign(group, { join_mode: mode, pending_join_mode: null, pending_from: null })
          return json(route, [{ result: 'applied', applies_at: new Date().toISOString() }])
        }
        const at = new Date(Date.now() + 86_400_000).toISOString()
        Object.assign(group, { pending_join_mode: mode, pending_from: at })
        return json(route, [{ result: 'pending', applies_at: at }])
      }
    }
    return route.fallback()
  })
  return server
}

/**
 * The group-photos bucket answered inside the test like Supabase Storage: upload, list, remove
 * and download. Register after mockGroupsServer (with the same server).
 */
export async function mockGroupPhotos(page: Page, server: GroupsServer) {
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({
      status,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })
  await page.route(new RegExp('/storage/v1/object/(list/)?group-photos'), (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    const method = request.method()
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const { pathname } = new URL(request.url())
    if (pathname === '/storage/v1/object/list/group-photos' && method === 'POST') {
      const { prefix } = request.postDataJSON() as { prefix: string }
      return json(
        route,
        [...server.photos.keys()]
          .filter((name) => name.startsWith(prefix + '/'))
          .map((name) => ({ name: name.slice(prefix.length + 1), id: name })),
      )
    }
    if (pathname === '/storage/v1/object/group-photos' && method === 'DELETE') {
      const { prefixes } = request.postDataJSON() as { prefixes: string[] }
      const removed = prefixes.filter((name) => server.photos.delete(name))
      return json(
        route,
        removed.map((name) => ({ name })),
      )
    }
    const name = decodeURIComponent(pathname.replace('/storage/v1/object/group-photos/', ''))
    if (method === 'POST') {
      server.photos.set(name, uploadedFile(request))
      return json(route, { Key: 'group-photos/' + name })
    }
    if (method === 'GET') {
      const file = server.photos.get(name)
      if (!file)
        return json(
          route,
          { statusCode: '404', error: 'not_found', message: 'Object not found' },
          400,
        )
      return route.fulfill({
        status: 200,
        headers: CORS,
        contentType: file.contentType,
        body: file.bytes,
      })
    }
    return route.fallback()
  })
}
