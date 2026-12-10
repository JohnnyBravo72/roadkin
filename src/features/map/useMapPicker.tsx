import { useCallback } from 'react'
import { useSheet } from '../../components/sheet/sheetContext'
import { MapPicker } from './MapPicker'
import type { LngLat } from './mapStyle'

export interface PickPointOptions {
  /** The sheet's heading and accessible name, e.g. "Meeting point". */
  title: string
  initial?: LngLat | null
  onPick: (point: LngLat) => void
}

/**
 * Opens the map point picker in the shared bottom sheet: Back, Escape and the close button
 * cancel it, like every sheet; "Use this point" closes it and hands the point over.
 * For ride-outs (M5.2), and later the Map, quests, routes and the admin area.
 */
export function useMapPicker() {
  const sheet = useSheet()
  return useCallback(
    ({ title, initial, onPick }: PickPointOptions) => {
      sheet.open(
        <div className="wrap">
          <MapPicker
            title={title}
            initial={initial}
            onConfirm={(point) => {
              sheet.close()
              onPick(point)
            }}
          />
        </div>,
        { label: title },
      )
    },
    [sheet],
  )
}
