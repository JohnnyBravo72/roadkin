import type { ChatPhotoImages } from '../image/chatImage'
import { supabase } from '../supabase'
import { isSuspended } from './kin'
import { report, type ReportReason } from './reports'

/**
 * Chat (M7 tasks 11 and 12, RK-205, D54; supabase/migrations/*_group_chat.sql and
 * *_chat_list.sql, docs/ARCHITECTURE.md §5). The database decides who reads what: a group's
 * members from when they joined, never a message across a block, and only while they are members.
 * So nothing here filters; a chat the rider may not read simply isn't there. Messages are read
 * when the screen asks and never kept on the phone.
 */

export const MESSAGE_MAX = 1000
/** Messages read at a time. */
export const PAGE = 50

export interface Conversation {
  id: string
  kind: 'group' | 'friend'
  groupId: string | null
  /** A friend chat's friend (task 13). */
  riderId: string | null
  /** The group's name, or a friend chat's friend's. */
  title: string
  /** The group's photo in the group-photos bucket, or null. */
  photoPath: string | null
  /** The last message the rider may read, or null in an empty chat. */
  last: {
    at: string
    /** Null once deleted, and for a pin or a photo. */
    body: string | null
    /** A pin says "Location shared", a photo "Photo" (M9b, D83). */
    kind: MessageKind
    sender: string | null
    mine: boolean
  } | null
  /** The rider's role in the group: an owner or admin may delete any message in it. */
  myRole: 'owner' | 'admin' | 'member' | null
  unread: number
  muted: boolean
  /** False in a friend chat once either turned Direct messages off: readable, closed for writing. */
  canWrite: boolean
}

/** A location pin's place (M9b, D83): shown while the chat is live for the reader, for 3 hours. */
export interface ChatPin {
  lat: number
  lng: number
  /** In metres. */
  accuracy: number
  /** When it stops being shown, and is deleted. */
  until: string
}

/** A photo message's two files in the chat-photos bucket, and the photo's size (M9b, D83). */
export interface ChatPhoto {
  path: string
  previewPath: string
  width: number
  height: number
}

export type MessageKind = 'text' | 'pin' | 'photo'

export interface ChatMessage {
  id: number
  senderId: string
  senderName: string | null
  /** As the reader may see it. */
  senderAvatar: string | null
  /** Null once deleted, and for a pin or a photo. */
  body: string | null
  /** A text, a location pin or a photo (M9b, D83). */
  kind: MessageKind
  /** A pin's place, or null once it expired, the message was deleted or the chat ended. */
  pin: ChatPin | null
  /** A photo's files, or null once the message was deleted. */
  photo: ChatPhoto | null
  at: string
  deletedBy: 'sender' | 'group_admin' | 'moderator' | null
  mine: boolean
}

/** What went wrong (keys under chat.errors in the language files). */
export type ChatErrorKey =
  | 'network'
  | 'unavailable'
  | 'body'
  | 'tooFast'
  | 'dailyLimit'
  | 'testersOnly'
  | 'age'
  | 'suspended'
  | 'pin'
  | 'pinVague'
  | 'pinsOff'
  | 'photo'
  | 'photosOff'
  | 'photoDailyLimit'
  | 'photoSlot'
  | 'photoMissing'
  | 'unknown'

export type ChatResult<T> = { ok: true; value: T } | { ok: false; error: ChatErrorKey }

const RULES: Record<string, ChatErrorKey> = {
  'chat.unavailable': 'unavailable',
  'chat.body': 'body',
  'chat.too_fast': 'tooFast',
  'chat.daily_limit': 'dailyLimit',
  'chat.pin': 'pin',
  'chat.pin_vague': 'pinVague',
  'chat.pins_off': 'pinsOff',
  'chat.photo': 'photo',
  'chat.photos_off': 'photosOff',
  'chat.photo_daily_limit': 'photoDailyLimit',
  'chat.photo_slot': 'photoSlot',
  'chat.photo_missing': 'photoMissing',
  'group.testers_only': 'testersOnly',
  'group.age': 'age',
}

function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  if (error instanceof TypeError) return true
  const text = String((error as { message?: unknown } | null)?.message ?? '')
  return /failed to fetch|networkerror|load failed|network request failed/i.test(text)
}

function failure(error: unknown): { ok: false; error: ChatErrorKey } {
  if (isNetworkError(error)) return { ok: false, error: 'network' }
  if (isSuspended(error)) return { ok: false, error: 'suspended' }
  const message = String((error as { message?: unknown } | null)?.message ?? '')
  return { ok: false, error: RULES[message] ?? 'unknown' }
}

async function run<T>(
  call: () => PromiseLike<{ data: T | null; error: unknown }>,
): Promise<ChatResult<T | null>> {
  try {
    const { data, error } = await call()
    if (error) return failure(error)
    return { ok: true, value: data }
  } catch (error) {
    return failure(error)
  }
}

interface ConversationRow {
  id: string
  kind: string
  group_id: string | null
  /** Missing from a database before task 13, as can_write. */
  rider_id?: string | null
  title: string | null
  photo_path: string | null
  last_at: string | null
  last_body: string | null
  last_sender: string | null
  last_mine: boolean | null
  my_role: string | null
  unread: number | null
  muted: boolean | null
  can_write?: boolean | null
  /** Missing from a database before M9b task 1. */
  last_kind?: string | null
}

/** The rider's chats, the latest line first. */
export async function myConversations(): Promise<ChatResult<Conversation[]>> {
  const result = await run(() => supabase().rpc('my_conversations'))
  if (!result.ok) return result
  return {
    ok: true,
    value: ((result.value ?? []) as unknown as ConversationRow[]).map((row) => ({
      id: row.id,
      kind: row.kind === 'friend' ? 'friend' : 'group',
      groupId: row.group_id,
      riderId: row.rider_id ?? null,
      title: row.title ?? '',
      photoPath: row.photo_path,
      last: row.last_at
        ? {
            at: row.last_at,
            body: row.last_body,
            kind: kindOf(row.last_kind),
            sender: row.last_sender,
            mine: row.last_mine === true,
          }
        : null,
      myRole:
        row.my_role === 'owner' || row.my_role === 'admin' || row.my_role === 'member'
          ? row.my_role
          : null,
      unread: row.unread ?? 0,
      muted: row.muted === true,
      canWrite: row.can_write !== false,
    })),
  }
}

interface MessageRow {
  id: number
  sender_id: string
  display_name: string | null
  avatar_path: string | null
  body: string | null
  created_at: string
  deleted_by: string | null
  mine: boolean | null
  /** Missing from a database before M9b task 1, as the pin's columns. */
  kind?: string | null
  pin_lat?: number | null
  pin_lng?: number | null
  pin_accuracy_m?: number | null
  pin_until?: string | null
  /** Missing from a database before M9b task 3. */
  photo_path?: string | null
  photo_preview_path?: string | null
  photo_width?: number | null
  photo_height?: number | null
}

function kindOf(kind: string | null | undefined): MessageKind {
  return kind === 'pin' || kind === 'photo' ? kind : 'text'
}

function photoOf(row: MessageRow): ChatPhoto | null {
  return typeof row.photo_path === 'string' &&
    typeof row.photo_preview_path === 'string' &&
    typeof row.photo_width === 'number' &&
    typeof row.photo_height === 'number'
    ? {
        path: row.photo_path,
        previewPath: row.photo_preview_path,
        width: row.photo_width,
        height: row.photo_height,
      }
    : null
}

function pinOf(row: MessageRow): ChatPin | null {
  return typeof row.pin_lat === 'number' &&
    typeof row.pin_lng === 'number' &&
    typeof row.pin_accuracy_m === 'number' &&
    typeof row.pin_until === 'string'
    ? { lat: row.pin_lat, lng: row.pin_lng, accuracy: row.pin_accuracy_m, until: row.pin_until }
    : null
}

const DELETED_BY = ['sender', 'group_admin', 'moderator'] as const

/** A page of a chat, oldest first: the newest `PAGE`, or those before the message `before`. */
export async function conversationMessages(
  conversation: string,
  before?: number,
): Promise<ChatResult<ChatMessage[]>> {
  const result = await run(() =>
    supabase().rpc('conversation_messages', { conversation, before, page: PAGE }),
  )
  if (!result.ok) return result
  return {
    ok: true,
    value: ((result.value ?? []) as MessageRow[])
      .map((row) => ({
        id: row.id,
        senderId: row.sender_id,
        senderName: row.display_name,
        senderAvatar: row.avatar_path,
        body: row.body,
        kind: kindOf(row.kind),
        pin: row.kind === 'pin' ? pinOf(row) : null,
        photo: row.kind === 'photo' ? photoOf(row) : null,
        at: row.created_at,
        deletedBy: DELETED_BY.includes(row.deleted_by as (typeof DELETED_BY)[number])
          ? (row.deleted_by as (typeof DELETED_BY)[number])
          : null,
        mine: row.mine === true,
      }))
      .reverse(),
  }
}

/** Sends one message; answers its id. */
export async function sendMessage(conversation: string, body: string): Promise<ChatResult<number>> {
  const result = await run(() => supabase().rpc('send_message', { conversation, body }))
  if (!result.ok) return result
  return typeof result.value === 'number'
    ? { ok: true, value: result.value }
    : { ok: false, error: 'unknown' }
}

/**
 * Shares one reading of the rider's position as a pin (M9b, D83): sent only by their tap, shown
 * for 3 hours. Answers its id.
 */
export async function sendPin(
  conversation: string,
  at: { lat: number; lng: number; accuracy: number },
): Promise<ChatResult<number>> {
  const result = await run(() =>
    supabase().rpc('send_pin', {
      conversation,
      lat: at.lat,
      lng: at.lng,
      accuracy: at.accuracy,
    }),
  )
  if (!result.ok) return result
  return typeof result.value === 'number'
    ? { ok: true, value: result.value }
    : { ok: false, error: 'unknown' }
}

// ---------- photos (M9b task 4, D83) ----------
const PHOTO_BUCKET = 'chat-photos'

/**
 * Asks to send a photo in a chat: answers the slot the two files are named after. The database
 * checks the chat, its switch and the 30 photos a day here, before anything is uploaded.
 */
export async function startPhoto(conversation: string): Promise<ChatResult<string>> {
  const result = await run(() => supabase().rpc('start_photo', { conversation }))
  if (!result.ok) return result
  return typeof result.value === 'string'
    ? { ok: true, value: result.value }
    : { ok: false, error: 'unknown' }
}

/** Where a slot's photo and preview go: the rider's own folder (account deletion relies on it). */
export function chatPhotoPaths(riderId: string, slot: string, images: ChatPhotoImages) {
  return {
    photo: `${riderId}/${slot}.${images.photo.extension}`,
    preview: `${riderId}/${slot}-preview.${images.preview.extension}`,
  }
}

function storageStatus(error: unknown): number {
  const status = (error as { status?: unknown; statusCode?: unknown } | null) ?? {}
  return Number(status.status ?? status.statusCode ?? 0)
}

/**
 * Uploads a slot's photo and preview. A file already there (from a try that stopped half way)
 * counts as uploaded; Storage refusing one means the slot's 10 minutes are up ('photoSlot').
 */
export async function uploadChatPhoto(
  riderId: string,
  slot: string,
  images: ChatPhotoImages,
): Promise<ChatResult<null>> {
  const paths = chatPhotoPaths(riderId, slot, images)
  const files: [string, Blob][] = [
    [paths.photo, images.photo.blob],
    [paths.preview, images.preview.blob],
  ]
  for (const [path, blob] of files) {
    try {
      const { error } = await supabase().storage.from(PHOTO_BUCKET).upload(path, blob, {
        contentType: blob.type,
        // A name never gets another photo, so it can be kept for a year.
        cacheControl: '31536000',
        upsert: false,
      })
      if (error) {
        const status = storageStatus(error)
        if (status === 409 || /already exists|duplicate/i.test(String(error.message))) continue
        if (isNetworkError(error)) return { ok: false, error: 'network' }
        return { ok: false, error: status === 403 ? 'photoSlot' : 'photoMissing' }
      }
    } catch (error) {
      return { ok: false, error: isNetworkError(error) ? 'network' : 'photoMissing' }
    }
  }
  // The rider's own photo shows at once, from the phone.
  rememberChatPhoto(paths.photo, images.photo.blob)
  rememberChatPhoto(paths.preview, images.preview.blob)
  return { ok: true, value: null }
}

/** Sends the photo uploaded for a slot, with its size; answers the message's id. */
export async function sendPhoto(
  slot: string,
  size: { width: number; height: number },
): Promise<ChatResult<number>> {
  const result = await run(() =>
    supabase().rpc('send_photo', { slot, width: size.width, height: size.height }),
  )
  if (!result.ok) return result
  return typeof result.value === 'number'
    ? { ok: true, value: result.value }
    : { ok: false, error: 'unknown' }
}

// Photos load with the rider's session (the bucket is private; no shareable links), so the
// database's rule decides who sees them. A name always means the same photo: each loads once per
// visit, and a failed load is tried again next time.
const photoUrls = new Map<string, Promise<string | null>>()

function rememberChatPhoto(path: string, blob: Blob) {
  if (!photoUrls.has(path)) photoUrls.set(path, Promise.resolve(URL.createObjectURL(blob)))
}

/** An address an <img> can show for a chat photo's file, or null if it can't be loaded. */
export function chatPhotoUrl(path: string): Promise<string | null> {
  let url = photoUrls.get(path)
  if (!url) {
    url = supabase()
      .storage.from(PHOTO_BUCKET)
      .download(path)
      .then(
        ({ data }) => (data ? URL.createObjectURL(data) : null),
        () => null,
      )
    photoUrls.set(path, url)
    void url.then((loaded) => {
      if (!loaded) photoUrls.delete(path)
    })
  }
  return url
}

/** Whether pins and photos may be sent in this chat now (its switch, D83). */
export async function chatExtras(conversation: string): Promise<ChatResult<boolean>> {
  const result = await run(() => supabase().rpc('chat_extras', { conversation }))
  if (!result.ok) return result
  return { ok: true, value: result.value === true }
}

/** 'notFound': deleted already, gone, or not the rider's to delete. */
export async function deleteMessage(message: number): Promise<ChatResult<'deleted' | 'notFound'>> {
  const result = await run(() => supabase().rpc('delete_message', { message }))
  if (!result.ok) return result
  return { ok: true, value: result.value === 'deleted' ? 'deleted' : 'notFound' }
}

/** Read up to now. Nobody else learns of it. */
export async function markRead(conversation: string): Promise<ChatResult<null>> {
  const result = await run(() => supabase().rpc('mark_read', { conversation }))
  return result.ok ? { ok: true, value: null } : result
}

/** Answers whether the chat is muted now. */
export async function muteConversation(
  conversation: string,
  muted: boolean,
): Promise<ChatResult<boolean>> {
  const result = await run(() => supabase().rpc('mute_conversation', { conversation, muted }))
  return result.ok ? { ok: true, value: result.value === true } : result
}

/** The message and the five before it go to the moderators with the report. */
export function reportMessage(message: number, reason: ReportReason, note: string) {
  return report(() =>
    supabase().rpc('report_message', { message, reason, note: note.trim() || undefined }),
  )
}

/** A moderator's removal of one of the rider's own messages (task 12, part 3), from 30 days. */
export interface MessageRemoval {
  id: string
  messageId: number
  /** Why, in the moderator's words. */
  reason: string
  at: string
  reviewAskedAt: string | null
  reviewAnswer: 'kept' | 'restored' | null
}

/** The removals of the rider's own messages in a chat they read. */
export async function myMessageRemovals(
  conversation: string,
): Promise<ChatResult<MessageRemoval[]>> {
  const result = await run(() => supabase().rpc('my_message_removals', { conversation }))
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((row) => ({
      id: row.id,
      messageId: row.message_id,
      reason: row.reason,
      at: row.created_at,
      reviewAskedAt: row.review_asked_at,
      reviewAnswer:
        row.review_answer === 'kept' || row.review_answer === 'restored' ? row.review_answer : null,
    })),
  }
}

/** Once a removal. 'none': not the rider's, or more than 30 days ago. */
export async function askMessageRemovalReview(
  removal: string,
  note: string,
): Promise<ChatResult<'sent' | 'already' | 'none'>> {
  const result = await run(() =>
    supabase().rpc('ask_message_removal_review', { removal, note: note.trim() || undefined }),
  )
  if (!result.ok) return result
  const answer = result.value
  return answer === 'sent' || answer === 'already' || answer === 'none'
    ? { ok: true, value: answer }
    : { ok: false, error: 'unknown' }
}

/**
 * Whether a friend's screen offers Message (task 13): friends, no block, Direct messages on for
 * both. False for anyone who isn't a friend.
 */
export async function canMessage(rider: string): Promise<ChatResult<boolean>> {
  const result = await run(() => supabase().rpc('can_message', { rider }))
  return result.ok ? { ok: true, value: result.value === true } : result
}

/** The chat with a friend, made the first time. Answers its id. */
export async function openDirectChat(rider: string): Promise<ChatResult<string>> {
  const result = await run(() => supabase().rpc('open_direct_chat', { rider }))
  if (!result.ok) return result
  return typeof result.value === 'string'
    ? { ok: true, value: result.value }
    : { ok: false, error: 'unknown' }
}
