import { availableToday, type QuestCard } from '../../lib/api/quests'
import type { LngLat } from '../map/mapStyle'
import { kmBetween } from '../quests/distance'

/** The quest that can be ridden today with the nearest first stop, and how far that is. */
export function nearestQuest(
  quests: readonly QuestCard[],
  phone: LngLat,
  today: string,
): { quest: QuestCard; km: number } | null {
  let nearest: { quest: QuestCard; km: number } | null = null
  for (const quest of quests) {
    if (!quest.start || !availableToday(quest, today)) continue
    const km = kmBetween(phone, quest.start)
    if (!nearest || km < nearest.km) nearest = { quest, km }
  }
  return nearest
}
