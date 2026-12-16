import type { RidePoint } from '../../lib/api/rideOuts'

/** Which maps app a Directions link opens. */
export type MapsApp = 'apple' | 'geo' | 'web'

/**
 * The phone's own maps app, from the browser's description of itself: Apple Maps on an iPhone or
 * iPad (an iPad in desktop mode says it is a Mac with a touch screen), the rider's chosen maps
 * app through a `geo:` link on Android, and Google Maps in the browser anywhere else.
 */
export function mapsAppFor(userAgent: string, maxTouchPoints = 0): MapsApp {
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'apple'
  if (/Macintosh/.test(userAgent) && maxTouchPoints > 1) return 'apple'
  if (/Android/.test(userAgent)) return 'geo'
  return 'web'
}

const fixed = (value: number) => value.toFixed(6)

/**
 * A Directions link to a meeting point (ARCHITECTURE.md, Ride-outs): it opens the phone's maps
 * app with the coordinates, so no API key and no request from RoadKin. Only the point (and, on a
 * phone, its name) leaves the app, and only when the rider taps it.
 */
export function directionsUrl(point: RidePoint, name: string, app: MapsApp): string {
  const lat = fixed(point[1])
  const lng = fixed(point[0])
  switch (app) {
    case 'apple':
      // dirflg=d: by road. q names the pin.
      return `https://maps.apple.com/?daddr=${lat},${lng}&q=${encodeURIComponent(name)}&dirflg=d`
    case 'geo': {
      // Android's maps apps read the label in brackets after the point; brackets in the name
      // would end it early.
      const label = name.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim()
      const query = label ? `${lat},${lng}(${encodeURIComponent(label)})` : `${lat},${lng}`
      return `geo:${lat},${lng}?q=${query}`
    }
    case 'web':
      // Not openstreetmap.org: its website refuses visitors when it is busy (429, seen 16 Dec 2026).
      return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
  }
}

/** The Directions link for this phone. */
export function directionsHere(point: RidePoint, name: string): string {
  const app =
    typeof navigator === 'undefined'
      ? 'web'
      : mapsAppFor(navigator.userAgent, navigator.maxTouchPoints)
  return directionsUrl(point, name, app)
}
