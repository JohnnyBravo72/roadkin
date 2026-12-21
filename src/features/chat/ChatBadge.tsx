import type { Conversation } from '../../lib/api/chat'
import { GroupBadge } from '../groups/GroupRow'
import { Avatar } from '../profile/Avatar'

/** A chat's picture: the group's photo or initials, or a friend chat's friend's photo (task 13). */
export function ChatBadge({ chat }: { chat: Conversation }) {
  return chat.kind === 'friend' ? (
    <Avatar path={chat.photoPath} />
  ) : (
    <GroupBadge name={chat.title} photoPath={chat.photoPath} />
  )
}
