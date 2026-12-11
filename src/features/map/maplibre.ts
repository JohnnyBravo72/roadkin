// The map library, in a chunk of its own: loaded by loadMapLibre() only when a map opens,
// never with the app, and kept out of the offline precache (pwaOptions).
import { setWorkerUrl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import './mapCredit.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

// MapLibre looks for its worker next to its own file, which a build moves and renames.
setWorkerUrl(workerUrl)

export { AttributionControl, Map, Marker } from 'maplibre-gl'
export type { GeoJSONSource, MapMouseEvent } from 'maplibre-gl'
