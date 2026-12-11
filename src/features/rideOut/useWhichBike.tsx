import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useSheet } from '../../components/sheet/sheetContext'
import type { Bike } from '../../lib/api/garage'
import { WhichBikeSheet } from './WhichBike'

/** Opens "Which bike today?" in the bottom sheet; picking a bike closes it. */
export function useWhichBike() {
  const sheet = useSheet()
  const { t } = useTranslation()
  return useCallback(
    (bikes: readonly Bike[], chosen: string | null, onPick: (bikeId: string) => void) => {
      sheet.open(<WhichBikeSheet bikes={bikes} chosen={chosen} onPick={onPick} />, {
        label: t('rideOut.bike.title'),
      })
    },
    [sheet, t],
  )
}
