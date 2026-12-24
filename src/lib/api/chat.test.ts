import { beforeEach, describe, expect, it, vi } from 'vitest'

// A fake Supabase client: the test sets what each function answers.
const upload = vi.fn()
const download = vi.fn()
const client = { rpc: vi.fn(), storage: { from: vi.fn(() => ({ upload, download })) } }
vi.mock('../supabase', () => ({ supabase: () => client }))

const api = await import('./chat')

const answer = (data: unknown) => ({ data, error: null })
const refused = (message: string, code = '22023') => ({ data: null, error: { message, code } })

const CHAT = {
  id: 'c1',
  kind: 'group',
  group_id: 'g1',
  title: 'Vidzemes vilki',
  photo_path: null,
  last_at: '2026-12-20T09:05:00Z',
  last_body: 'Rīt 9:00 pie Ulbrokas',
  last_sender: 'Oskars',
  last_mine: false,
  my_role: 'admin',
  unread: 2,
  muted: false,
}

beforeEach(() => {
  client.rpc.mockReset()
  client.storage.from.mockClear()
  upload.mockReset()
  download.mockReset()
})

describe('the chat list', () => {
  it('reads a chat as the list shows it', async () => {
    client.rpc.mockResolvedValue(answer([CHAT]))
    expect(await api.myConversations()).toEqual({
      ok: true,
      value: [
        {
          id: 'c1',
          kind: 'group',
          groupId: 'g1',
          riderId: null,
          title: 'Vidzemes vilki',
          photoPath: null,
          last: {
            at: '2026-12-20T09:05:00Z',
            body: 'Rīt 9:00 pie Ulbrokas',
            // A database before M9b task 1 has no last_kind: a text.
            kind: 'text',
            sender: 'Oskars',
            mine: false,
          },
          myRole: 'admin',
          unread: 2,
          muted: false,
          canWrite: true,
        },
      ],
    })
    expect(client.rpc).toHaveBeenCalledWith('my_conversations')
  })

  it("has no last line in an empty chat, and no role it doesn't know", async () => {
    client.rpc.mockResolvedValue(
      answer([
        {
          ...CHAT,
          last_at: null,
          last_body: null,
          last_sender: null,
          last_mine: null,
          my_role: 'x',
        },
      ]),
    )
    const result = await api.myConversations()
    expect(result.ok && result.value[0]).toMatchObject({ last: null, myRole: null })
  })

  it("reads a friend chat's friend, and that it is closed for writing", async () => {
    client.rpc.mockResolvedValue(
      answer([
        {
          ...CHAT,
          kind: 'friend',
          group_id: null,
          rider_id: 'f1',
          title: 'Anna',
          can_write: false,
        },
      ]),
    )
    const result = await api.myConversations()
    expect(result.ok && result.value[0]).toMatchObject({
      kind: 'friend',
      riderId: 'f1',
      title: 'Anna',
      canWrite: false,
    })
  })
})

describe('one chat', () => {
  const ROW = {
    id: 7,
    sender_id: 'r1',
    display_name: 'Oskars',
    avatar_path: null,
    body: 'Sveiki',
    created_at: '2026-12-20T09:00:00Z',
    deleted_by: null,
    mine: false,
  }

  it('asks for the newest 50 and shows them oldest first', async () => {
    client.rpc.mockResolvedValue(answer([{ ...ROW, id: 8 }, ROW]))
    const result = await api.conversationMessages('c1')
    expect(client.rpc).toHaveBeenCalledWith('conversation_messages', {
      conversation: 'c1',
      before: undefined,
      page: 50,
    })
    expect(result.ok && result.value.map((message) => message.id)).toEqual([7, 8])
  })

  it('asks for the page before a message, and keeps who deleted one', async () => {
    client.rpc.mockResolvedValue(answer([{ ...ROW, body: null, deleted_by: 'group_admin' }]))
    const result = await api.conversationMessages('c1', 7)
    expect(client.rpc).toHaveBeenCalledWith('conversation_messages', {
      conversation: 'c1',
      before: 7,
      page: 50,
    })
    expect(result.ok && result.value[0]).toMatchObject({ body: null, deletedBy: 'group_admin' })
  })

  it('reads a pin with its place while it is shown, and without once it is not (M9b, D83)', async () => {
    client.rpc.mockResolvedValue(
      answer([
        {
          ...ROW,
          id: 9,
          body: null,
          kind: 'pin',
          pin_lat: 56.95,
          pin_lng: 24.1,
          pin_accuracy_m: 12,
          pin_until: '2026-12-24T12:00:00Z',
        },
        {
          ...ROW,
          id: 8,
          body: null,
          kind: 'pin',
          pin_lat: null,
          pin_lng: null,
          pin_accuracy_m: null,
          pin_until: null,
        },
      ]),
    )
    const result = await api.conversationMessages('c1')
    expect(result.ok && result.value.map((message) => [message.kind, message.pin])).toEqual([
      ['pin', null],
      ['pin', { lat: 56.95, lng: 24.1, accuracy: 12, until: '2026-12-24T12:00:00Z' }],
    ])
  })
})

describe('photos (M9b task 4, D83)', () => {
  const PHOTO = {
    id: 11,
    sender_id: 'r1',
    display_name: 'Oskars',
    avatar_path: null,
    body: null,
    created_at: '2026-12-24T09:00:00Z',
    deleted_by: null,
    mine: false,
    kind: 'photo',
    photo_path: 'r1/s1.webp',
    photo_preview_path: 'r1/s1-preview.webp',
    photo_width: 1600,
    photo_height: 1200,
  }
  const image = (type: string, width: number, height: number) => ({
    blob: new Blob(['x'], { type }),
    extension: type === 'image/webp' ? ('webp' as const) : ('jpg' as const),
    width,
    height,
  })
  const IMAGES = {
    photo: image('image/webp', 1600, 1200),
    preview: image('image/jpeg', 480, 360),
  }

  it('reads a photo with its two files and size, and none once deleted', async () => {
    client.rpc.mockResolvedValue(
      answer([
        PHOTO,
        {
          ...PHOTO,
          id: 10,
          deleted_by: 'sender',
          photo_path: null,
          photo_preview_path: null,
          photo_width: null,
          photo_height: null,
        },
      ]),
    )
    const result = await api.conversationMessages('c1')
    expect(result.ok && result.value.map((message) => [message.kind, message.photo])).toEqual([
      ['photo', null],
      [
        'photo',
        { path: 'r1/s1.webp', previewPath: 'r1/s1-preview.webp', width: 1600, height: 1200 },
      ],
    ])
  })

  it('shows a photo in the chat list as a photo', async () => {
    client.rpc.mockResolvedValue(answer([{ ...CHAT, last_body: null, last_kind: 'photo' }]))
    const result = await api.myConversations()
    expect(result.ok && result.value[0].last).toMatchObject({ kind: 'photo', body: null })
  })

  it('asks for a slot first, and says why there is none', async () => {
    client.rpc.mockResolvedValue(answer('s1'))
    expect(await api.startPhoto('c1')).toEqual({ ok: true, value: 's1' })
    expect(client.rpc).toHaveBeenCalledWith('start_photo', { conversation: 'c1' })
    for (const [message, key] of [
      ['chat.photos_off', 'photosOff'],
      ['chat.photo_daily_limit', 'photoDailyLimit'],
    ]) {
      client.rpc.mockResolvedValue(refused(message))
      expect(await api.startPhoto('c1')).toEqual({ ok: false, error: key })
    }
  })

  it("uploads the photo and its preview into the rider's own folder, never over a file", async () => {
    upload.mockResolvedValue({ data: {}, error: null })
    expect(await api.uploadChatPhoto('r1', 's1', IMAGES)).toEqual({ ok: true, value: null })
    expect(client.storage.from).toHaveBeenCalledWith('chat-photos')
    expect(upload.mock.calls.map(([path, blob, options]) => [path, blob.type, options])).toEqual([
      [
        'r1/s1.webp',
        'image/webp',
        { contentType: 'image/webp', cacheControl: '31536000', upsert: false },
      ],
      [
        'r1/s1-preview.jpg',
        'image/jpeg',
        { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false },
      ],
    ])
  })

  it('counts a file already uploaded by an earlier try, and says when the slot is gone', async () => {
    upload.mockResolvedValueOnce({
      data: null,
      error: { message: 'The resource already exists', statusCode: '409' },
    })
    upload.mockResolvedValueOnce({ data: {}, error: null })
    expect(await api.uploadChatPhoto('r1', 's1', IMAGES)).toEqual({ ok: true, value: null })
    upload.mockResolvedValueOnce({
      data: null,
      error: { message: 'new row violates row-level security policy', statusCode: '403' },
    })
    expect(await api.uploadChatPhoto('r1', 's2', IMAGES)).toEqual({ ok: false, error: 'photoSlot' })
    upload.mockResolvedValueOnce({ data: null, error: { message: 'Internal', statusCode: '500' } })
    expect(await api.uploadChatPhoto('r1', 's3', IMAGES)).toEqual({
      ok: false,
      error: 'photoMissing',
    })
  })

  it('sends the photo with its size, and says why not', async () => {
    client.rpc.mockResolvedValue(answer(44))
    expect(await api.sendPhoto('s1', { width: 1600, height: 1200 })).toEqual({
      ok: true,
      value: 44,
    })
    expect(client.rpc).toHaveBeenCalledWith('send_photo', { slot: 's1', width: 1600, height: 1200 })
    for (const [message, key] of [
      ['chat.photo', 'photo'],
      ['chat.photo_slot', 'photoSlot'],
      ['chat.photo_missing', 'photoMissing'],
    ]) {
      client.rpc.mockResolvedValue(refused(message))
      expect(await api.sendPhoto('s1', { width: 1600, height: 1200 })).toEqual({
        ok: false,
        error: key,
      })
    }
  })

  it('loads a photo once with the session, and again after a failed load', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x')
    download.mockResolvedValueOnce({ data: null, error: { message: 'not found' } })
    expect(await api.chatPhotoUrl('r9/a.webp')).toBeNull()
    download.mockResolvedValue({ data: new Blob(['x']), error: null })
    expect(await api.chatPhotoUrl('r9/a.webp')).toBe('blob:x')
    expect(await api.chatPhotoUrl('r9/a.webp')).toBe('blob:x')
    expect(download).toHaveBeenCalledTimes(2)
    expect(download).toHaveBeenCalledWith('r9/a.webp')
  })
})

describe('location pins (M9b, D83)', () => {
  it('shares one reading and answers the new message', async () => {
    client.rpc.mockResolvedValue(answer(43))
    expect(await api.sendPin('c1', { lat: 56.95, lng: 24.1, accuracy: 12 })).toEqual({
      ok: true,
      value: 43,
    })
    expect(client.rpc).toHaveBeenCalledWith('send_pin', {
      conversation: 'c1',
      lat: 56.95,
      lng: 24.1,
      accuracy: 12,
    })
  })

  it.each([
    ['chat.pin', 'pin'],
    ['chat.pin_vague', 'pinVague'],
    ['chat.pins_off', 'pinsOff'],
  ])('says why it was refused: %s', async (message, key) => {
    client.rpc.mockResolvedValue(refused(message, '22023'))
    expect(await api.sendPin('c1', { lat: 56.95, lng: 24.1, accuracy: 12 })).toEqual({
      ok: false,
      error: key,
    })
  })

  it('asks whether pins may be shared in a chat', async () => {
    client.rpc.mockResolvedValue(answer(true))
    expect(await api.chatExtras('c1')).toEqual({ ok: true, value: true })
    expect(client.rpc).toHaveBeenCalledWith('chat_extras', { conversation: 'c1' })
  })
})

describe('writing', () => {
  it('sends and answers the new message', async () => {
    client.rpc.mockResolvedValue(answer(42))
    expect(await api.sendMessage('c1', 'Sveiki')).toEqual({ ok: true, value: 42 })
    expect(client.rpc).toHaveBeenCalledWith('send_message', { conversation: 'c1', body: 'Sveiki' })
  })

  it.each([
    ['chat.unavailable', '42501', 'unavailable'],
    ['chat.body', '22023', 'body'],
    ['chat.too_fast', '22023', 'tooFast'],
    ['chat.daily_limit', '22023', 'dailyLimit'],
    ['group.testers_only', '42501', 'testersOnly'],
    ['group.age', '42501', 'age'],
    ['account.suspended', '42501', 'suspended'],
    ['something else', 'XX000', 'unknown'],
  ])('says why it was refused: %s', async (message, code, key) => {
    client.rpc.mockResolvedValue(refused(message, code))
    expect(await api.sendMessage('c1', 'Sveiki')).toEqual({ ok: false, error: key })
  })

  it('says when there is no connection', async () => {
    client.rpc.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await api.sendMessage('c1', 'Sveiki')).toEqual({ ok: false, error: 'network' })
  })

  it('deletes, or says the message is no longer there', async () => {
    client.rpc.mockResolvedValueOnce(answer('deleted')).mockResolvedValueOnce(answer('not_found'))
    expect(await api.deleteMessage(7)).toEqual({ ok: true, value: 'deleted' })
    expect(await api.deleteMessage(7)).toEqual({ ok: true, value: 'notFound' })
  })

  it('mutes, and says whether it is muted now', async () => {
    client.rpc.mockResolvedValue(answer(true))
    expect(await api.muteConversation('c1', true)).toEqual({ ok: true, value: true })
    expect(client.rpc).toHaveBeenCalledWith('mute_conversation', {
      conversation: 'c1',
      muted: true,
    })
  })

  it('reports a message, without an empty note', async () => {
    client.rpc.mockResolvedValue(answer('sent'))
    expect(await api.reportMessage(7, 'harassment', '  ')).toEqual({ ok: true, value: 'sent' })
    expect(client.rpc).toHaveBeenCalledWith('report_message', {
      message: 7,
      reason: 'harassment',
      note: undefined,
    })
  })
})

describe("a moderator's removal (part 3)", () => {
  it("reads why one of the rider's own messages went, and a review's answer", async () => {
    client.rpc.mockResolvedValue(
      answer([
        {
          id: 'z1',
          message_id: 4,
          reason: 'Insults',
          created_at: '2026-12-21T10:00:00Z',
          review_asked_at: null,
          review_answer: 'later',
        },
      ]),
    )
    expect(await api.myMessageRemovals('c1')).toEqual({
      ok: true,
      value: [
        {
          id: 'z1',
          messageId: 4,
          reason: 'Insults',
          at: '2026-12-21T10:00:00Z',
          reviewAskedAt: null,
          reviewAnswer: null,
        },
      ],
    })
    expect(client.rpc).toHaveBeenCalledWith('my_message_removals', { conversation: 'c1' })
  })

  it('asks once for a review, without an empty note', async () => {
    client.rpc.mockResolvedValueOnce(answer('sent')).mockResolvedValueOnce(answer('strange'))
    expect(await api.askMessageRemovalReview('z1', ' ')).toEqual({ ok: true, value: 'sent' })
    expect(client.rpc).toHaveBeenCalledWith('ask_message_removal_review', {
      removal: 'z1',
      note: undefined,
    })
    expect(await api.askMessageRemovalReview('z1', 'A joke')).toEqual({
      ok: false,
      error: 'unknown',
    })
  })
})

describe('direct messages (task 13)', () => {
  it("asks whether a friend's screen offers Message, and opens the chat with them", async () => {
    client.rpc.mockResolvedValueOnce(answer(true)).mockResolvedValueOnce(answer('c2'))
    expect(await api.canMessage('f1')).toEqual({ ok: true, value: true })
    expect(client.rpc).toHaveBeenCalledWith('can_message', { rider: 'f1' })
    expect(await api.openDirectChat('f1')).toEqual({ ok: true, value: 'c2' })
    expect(client.rpc).toHaveBeenLastCalledWith('open_direct_chat', { rider: 'f1' })
  })

  it('says when the chat may not be opened', async () => {
    client.rpc.mockResolvedValue(refused('chat.unavailable', '42501'))
    expect(await api.openDirectChat('s1')).toEqual({ ok: false, error: 'unavailable' })
  })
})
