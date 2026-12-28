import type { CameraFacing } from '../../lib/camera/qrCamera'

/**
 * Which camera the rider last used for a quest's photos (D91): the quests with the front one, on
 * this phone only. Every quest starts with the back camera, and it is forgotten once complete.
 */
const KEY = 'roadkin.questFrontCamera'

function quests(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function rememberedCamera(questId: string): CameraFacing {
  return quests().includes(questId) ? 'user' : 'environment'
}

export function rememberCamera(questId: string, facing: CameraFacing) {
  const others = quests().filter((id) => id !== questId)
  const front = facing === 'user' ? [...others, questId] : others
  try {
    if (front.length) localStorage.setItem(KEY, JSON.stringify(front))
    else localStorage.removeItem(KEY)
  } catch {
    // Private mode: the next photo starts with the back camera.
  }
}
