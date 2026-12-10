import type { StyleSpecification } from 'maplibre-gl'
import { STYLE_URL } from './mapStyle'

export type MapLibre = typeof import('./maplibre')

let library: Promise<MapLibre> | null = null

/** Downloads the map library once, the first time a map opens. A failure can be retried. */
export function loadMapLibre(): Promise<MapLibre> {
  library ??= import('./maplibre').catch((error: unknown) => {
    library = null
    throw error
  })
  return library
}

/** OpenFreeMap's style, fetched each time a map opens (it names the current tiles). */
export async function loadStyle(): Promise<StyleSpecification> {
  const response = await fetch(STYLE_URL)
  if (!response.ok) throw new Error(`map style: ${response.status}`)
  return (await response.json()) as StyleSpecification
}
