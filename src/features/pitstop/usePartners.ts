import type { KinErrorKey } from '../../lib/api/kin'
import { pitstopPartner, pitstopPartners, type PitstopPartner } from '../../lib/api/partners'
import { partnerQuests, type QuestCard } from '../../lib/api/quests'
import { peekKept } from '../../lib/kept/kept'
import { useKept } from '../../lib/kept/useKept'

const KEY = 'partners'

/** The published partners, as last loaded at once, then asked again. */
export function usePartners() {
  return useKept<PitstopPartner[], KinErrorKey>(KEY, 'public', pitstopPartners)
}

/** One published partner (null when there is none): from the list meanwhile. */
export function usePartner(id: string): {
  partner: PitstopPartner | null | undefined
  failed: boolean
} {
  const { value, error } = useKept<PitstopPartner | null, KinErrorKey>(
    `partner:${id}`,
    (partner) => (partner ? 'public' : 'visit'),
    () => pitstopPartner(id),
  )
  const partner =
    value === undefined ? peekKept<PitstopPartner[]>(KEY)?.find((one) => one.id === id) : value
  return { partner, failed: partner === undefined && error !== null }
}

/** A partner's published quests; undefined while they aren't known. */
export function usePartnerQuests(id: string): QuestCard[] | undefined {
  return useKept<QuestCard[]>(`partner-quests:${id}`, 'public', () => partnerQuests(id)).value
}
