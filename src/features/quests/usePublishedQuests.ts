import { publishedQuests, type QuestCard, type QuestKind } from '../../lib/api/quests'
import type { KinErrorKey } from '../../lib/api/kin'
import { peekKept } from '../../lib/kept/kept'
import { useKept } from '../../lib/kept/useKept'

const keyOf = (kind: QuestKind) => `quests:${kind}`

/** Published quests of one kind, newest first, as last loaded at once, then asked again. */
export function usePublishedQuests(kind: QuestKind) {
  return useKept<QuestCard[], KinErrorKey>(keyOf(kind), 'public', () => publishedQuests(kind))
}

/** A quest's card from the lists the phone has: its name and cover while its page loads. */
export function keptQuestCard(id: string): QuestCard | undefined {
  return [
    ...(peekKept<QuestCard[]>(keyOf('thematic')) ?? []),
    ...(peekKept<QuestCard[]>(keyOf('partner')) ?? []),
  ].find((quest) => quest.id === id)
}
