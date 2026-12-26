import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LngLat } from '../map/mapStyle'
import { useMapPicker } from '../map/useMapPicker'
import { usePhonePosition, type PositionProblem } from '../map/usePhonePosition'

/**
 * A point picked on the map, while the app is open: Pitstop's screens share it, so the list and a
 * place's page measure from the same point. Never stored, never sent.
 */
let pickedHere: LngLat | null = null

export interface LookFrom {
  from: LngLat | null
  source: 'phone' | 'picked' | null
  problem: PositionProblem | null
  locate: () => void
  pick: () => void
}

/**
 * Where Pitstop measures "nearest" from (ARCHITECTURE.md, Pitstop): the phone's position, read
 * without asking only when location is already allowed and otherwise only on a tap, or a point
 * the rider picks on the map. Worked out on the phone: the point never leaves it.
 */
export function useLookFrom(): LookFrom {
  const { t } = useTranslation()
  const { phone, problem, locate: locatePhone } = usePhonePosition()
  const [picked, setPicked] = useState<LngLat | null>(pickedHere)
  const openPicker = useMapPicker()

  const locate = useCallback(() => {
    pickedHere = null
    setPicked(null)
    void locatePhone()
  }, [locatePhone])

  const from = picked ?? phone
  const pick = useCallback(() => {
    openPicker({
      title: t('pitstop.near.pickTitle'),
      initial: from,
      onPick: (point) => {
        pickedHere = point
        setPicked(point)
      },
    })
  }, [openPicker, t, from])

  return { from, source: picked ? 'picked' : phone ? 'phone' : null, problem, locate, pick }
}
