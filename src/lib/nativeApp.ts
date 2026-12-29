/**
 * RoadKin inside the Android app (docs/NATIVE_APP_PLAN.md, N2): the same pages, served from the
 * phone itself. Here is what a browser does for a page and the app does through its own code
 * (android/app/src/main/java/lv/roadkin/app/AppPlugin.java). The app puts `Capacitor` on the
 * window; on the web there is none, and nothing of it is in the bundle.
 */
export interface NativeBridge {
  isNativePlatform: () => boolean
  nativePromise: (plugin: string, method: string, options?: object) => Promise<unknown>
}

/** The web app's address, which every shared link has: in the app its own is only this phone's. */
export const WEB_ROOT = 'https://johnnybravo72.github.io/roadkin/'

/** The app's side, or null in a browser. */
export function nativeBridge(): NativeBridge | null {
  const bridge = (window as { Capacitor?: NativeBridge }).Capacitor
  return bridge?.isNativePlatform() ? bridge : null
}

export const inNativeApp = () => nativeBridge() !== null

const call = (method: string, options?: object) => {
  const bridge = nativeBridge()
  return bridge
    ? bridge.nativePromise('RoadKinApp', method, options)
    : Promise.reject(new Error('Not in the app'))
}

/** An address that opens a screen of this app from another one: Google's way back. */
export async function nativeAddress(path: string): Promise<string> {
  const { scheme } = (await call('scheme')) as { scheme: string }
  return `${scheme}://${path}`
}

async function packed(file: File) {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error ?? new Error('Unreadable file'))
    reader.readAsDataURL(file)
  })
  return { name: file.name, type: file.type, data: url.slice(url.indexOf(',') + 1) }
}

/**
 * The app's page has no share sheet of its own: gives it the one browsers have, so every Share
 * button works the same in both. One file at a time, which is all we share. Run once at start-up.
 */
export function addShareSheet(): void {
  if (!inNativeApp() || typeof navigator.share === 'function') return
  Object.assign(navigator, {
    canShare: () => true,
    share: async ({ text, url, files }: ShareData = {}) => {
      const file = files?.[0]
      const words = [text, url].filter(Boolean).join('\n')
      await call('share', { text: words, ...(file ? await packed(file) : {}) })
    },
  })
}

/** Saves a file on the phone: a download in a browser, Android's "save as" in the app. */
export async function saveFile(file: File): Promise<void> {
  if (inNativeApp()) {
    await call('save', await packed(file))
    return
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.append(link)
  link.click()
  link.remove()
  // After the click has handed the file over.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
