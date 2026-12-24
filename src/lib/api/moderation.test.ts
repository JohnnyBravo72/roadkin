import { beforeEach, describe, expect, it, vi } from 'vitest'

// A fake Supabase client: the test sets what each function answers.
const client = { rpc: vi.fn() }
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

  it('asks for the photo a report holds', async () => {
    client.rpc.mockResolvedValueOnce(
      answer([{ path: 'a/s.webp', preview_path: 'a/s-preview.webp' }]),
    )
    expect(await api.reportedPhoto('r4')).toEqual({
      ok: true,
      value: { path: 'a/s.webp', previewPath: 'a/s-preview.webp' },
    })
    expect(client.rpc).toHaveBeenCalledWith('reported_photo', { report: 'r4' })
    client.rpc.mockResolvedValueOnce(answer([]))
    expect(await api.reportedPhoto('r4')).toEqual({ ok: true, value: null })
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
