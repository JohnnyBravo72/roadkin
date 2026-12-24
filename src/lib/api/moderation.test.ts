import { beforeEach, describe, expect, it, vi } from 'vitest'

// A fake Supabase client: the test sets what each function answers.
const client = { rpc: vi.fn(), functions: { invoke: vi.fn() } }
vi.mock('../supabase', () => ({ supabase: () => client }))

const api = await import('./moderation')

const answer = (data: unknown) => ({ data, error: null })

const QUEUED = {
  id: 'r4',
  created_at: '2026-12-21T10:00:00Z',
  context: 'message',
  context_id: 'c1',
  reason: 'harassment',
  note: null,
  evidence: {
    message_id: 12,
    group_name: 'Vidzemes vilki',
    messages: [
      { id: 11, sender: 'Oskars', body: 'Welcome!', at: '2026-12-21T09:50:00Z' },
      { id: 12, sender: null, body: 'Go away', at: '2026-12-21T09:55:00Z' },
      { id: 'x', body: 'not a message' },
    ],
  },
  rider_id: 'b5',
  display_name: 'Kaspars',
  handle: null,
  open_reports: 1,
  handled_reports: 0,
  suspensions: 0,
  suspended: false,
  suspended_until: null,
  review_asked_at: null,
  review_note: null,
  earlier_status: null,
  decided_by_me: null,
}

beforeEach(() => {
  client.rpc.mockReset()
})

describe('a reported message (M7 task 12, part 3)', () => {
  it('reads the message and the ones before it, and leaves out what is not one', async () => {
    client.rpc.mockResolvedValue(answer([QUEUED]))
    const result = await api.moderationQueue()
    expect(result.ok && result.value[0]).toMatchObject({
      context: 'message',
      evidence: {
        groupName: 'Vidzemes vilki',
        messageId: 12,
        messages: [
          { id: 11, sender: 'Oskars', body: 'Welcome!', at: '2026-12-21T09:50:00Z' },
          { id: 12, sender: null, body: 'Go away', at: '2026-12-21T09:55:00Z' },
        ],
      },
    })
  })

  it('reads a reported pin and photo by their kind, with no place or file in the copy (M9b)', async () => {
    client.rpc.mockResolvedValue(
      answer([
        {
          ...QUEUED,
          evidence: {
            message_id: 14,
            messages: [
              { id: 13, sender: 'Oskars', body: null, kind: 'pin', at: '2026-12-24T09:50:00Z' },
              { id: 14, sender: 'Oskars', body: null, kind: 'photo', at: '2026-12-24T09:55:00Z' },
              { id: 15, sender: 'Oskars', body: null, kind: 'text', at: '2026-12-24T09:56:00Z' },
            ],
          },
        },
      ]),
    )
    const result = await api.moderationQueue()
    expect(result.ok && result.value[0].evidence.messages).toEqual([
      { id: 13, sender: 'Oskars', body: null, kind: 'pin', at: '2026-12-24T09:50:00Z' },
      { id: 14, sender: 'Oskars', body: null, kind: 'photo', at: '2026-12-24T09:55:00Z' },
    ])
  })

  it('opens a reported photo through its 60-second link, never keeping it (M9b)', async () => {
    client.functions.invoke.mockResolvedValueOnce({
      data: {
        url: 'https://supabase.test/storage/v1/object/sign/chat-photos/a.webp?token=t',
        expires_in: 60,
      },
      error: null,
    })
    const fetched = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(new Blob(['x'], { type: 'image/webp' })))
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:held')
    expect(await api.openReportedPhoto('r4')).toEqual({ ok: true, url: 'blob:held' })
    expect(client.functions.invoke).toHaveBeenCalledWith('reported-photo', {
      body: { report: 'r4' },
    })
    expect(fetched).toHaveBeenCalledWith(
      'https://supabase.test/storage/v1/object/sign/chat-photos/a.webp?token=t',
      { cache: 'no-store', credentials: 'omit' },
    )
    fetched.mockRestore()
  })

  it('says when a report holds no photo, or the moderator may not open it', async () => {
    for (const [status, error] of [
      [404, 'none'],
      [403, 'forbidden'],
      [401, 'forbidden'],
      [500, 'unknown'],
    ] as const) {
      client.functions.invoke.mockResolvedValueOnce({
        data: null,
        error: { message: 'x', context: new Response(null, { status }) },
      })
      expect(await api.openReportedPhoto('r4')).toEqual({ ok: false, error })
    }
  })

  it('deletes it with a trimmed reason, and says when it was handled or gone already', async () => {
    client.rpc
      .mockResolvedValueOnce(answer('done'))
      .mockResolvedValueOnce(answer('not_open'))
      .mockResolvedValueOnce(answer('gone'))
    expect(await api.deleteReportedMessage('r4', ' Insults ')).toEqual({ ok: true, value: 'done' })
    expect(client.rpc).toHaveBeenCalledWith('delete_reported_message', {
      report: 'r4',
      reason: 'Insults',
    })
    expect(await api.deleteReportedMessage('r4', 'x')).toEqual({ ok: true, value: 'notOpen' })
    expect(await api.deleteReportedMessage('r4', 'x')).toEqual({ ok: true, value: 'gone' })
  })

  it('reads the reviews asked for, and answers one', async () => {
    client.rpc.mockResolvedValueOnce(
      answer([
        {
          id: 'x1',
          group_name: 'Vidzemes vilki',
          rider_id: 'b6',
          display_name: 'Ivars',
          handle: null,
          body: null,
          reason: 'Insults',
          created_at: '2026-12-20T18:00:00Z',
          review_asked_at: '2026-12-21T08:00:00Z',
          review_note: 'A joke',
          mine: true,
          kind: 'photo',
          report_id: 'r4',
        },
      ]),
    )
    const reviews = await api.messageRemovalReviews()
    expect(reviews.ok && reviews.value[0]).toMatchObject({
      id: 'x1',
      body: null,
      mine: true,
      kind: 'photo',
      reportId: 'r4',
    })

    client.rpc.mockResolvedValueOnce(answer('gone')).mockResolvedValueOnce(answer('not_asked'))
    expect(await api.answerMessageRemovalReview('x1', true)).toEqual({ ok: true, value: 'gone' })
    expect(client.rpc).toHaveBeenLastCalledWith('answer_message_removal_review', {
      removal: 'x1',
      restore: true,
    })
    expect(await api.answerMessageRemovalReview('x1', false)).toEqual({
      ok: true,
      value: 'notAsked',
    })
  })
})
