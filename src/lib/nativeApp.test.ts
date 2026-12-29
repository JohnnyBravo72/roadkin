import { afterEach, expect, it, vi } from 'vitest'
import { appRoot } from './appRoot'
import { addShareSheet, inNativeApp, saveFile } from './nativeApp'

const nativePromise = vi.fn(async () => ({}))
const inApp = () => vi.stubGlobal('Capacitor', { isNativePlatform: () => true, nativePromise })

afterEach(() => {
  vi.unstubAllGlobals()
  nativePromise.mockClear()
  Reflect.deleteProperty(navigator, 'share')
  Reflect.deleteProperty(navigator, 'canShare')
})

it('in a browser nothing changes', () => {
  addShareSheet()
  expect(inNativeApp()).toBe(false)
  expect(navigator.share).toBeUndefined()
  expect(appRoot()).toBe(`${window.location.origin}/`)
})

it("the app's links are the web app's, so anyone can open them", () => {
  inApp()
  expect(appRoot()).toBe('https://johnnybravo72.github.io/roadkin/')
})

it("the app gives the page Android's share sheet, with a text or a file", async () => {
  inApp()
  addShareSheet()
  await navigator.share({ text: 'Ride with me' })
  expect(nativePromise).toHaveBeenLastCalledWith('RoadKinApp', 'share', { text: 'Ride with me' })

  const card = new File(['abc'], 'card.jpg', { type: 'image/jpeg' })
  expect(navigator.canShare({ files: [card] })).toBe(true)
  await navigator.share({ files: [card] })
  expect(nativePromise).toHaveBeenLastCalledWith('RoadKinApp', 'share', {
    text: '',
    name: 'card.jpg',
    type: 'image/jpeg',
    data: btoa('abc'),
  })
})

it('the app asks where to save a file', async () => {
  inApp()
  await saveFile(new File(['<gpx/>'], 'route.gpx', { type: 'application/gpx+xml' }))
  expect(nativePromise).toHaveBeenLastCalledWith('RoadKinApp', 'save', {
    name: 'route.gpx',
    type: 'application/gpx+xml',
    data: btoa('<gpx/>'),
  })
})
