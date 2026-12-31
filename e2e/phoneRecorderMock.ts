import type { Page } from '@playwright/test'

/**
 * RoadKin inside the Android app, with a stand-in for its recorder (PhoneRecorderPlugin.java,
 * RecorderService.java). It lives outside the page, so it goes on while the page is hidden or closed.
 * The real one is tested on an emulator: e2e-android/.
 */
export interface FakePhone {
  /** The ride that records, or null. */
  running: string | null
  /** What the recorder wrote, by ride. */
  files: Map<string, string>
  /** Why it won't start. */
  refuses: 'denied' | 'gpsOff' | null
  saverStops: boolean
  starts: { ride: string; quietly?: boolean; stillMinutes?: number; rest?: object }[]
  keptGoing: number
  write: (line: string) => void
}

export async function mockPhoneRecorder(page: Page): Promise<FakePhone> {
  const phone: FakePhone = {
    running: null,
    files: new Map(),
    refuses: null,
    saverStops: false,
    starts: [],
    keptGoing: 0,
    write: (line) => {
      if (phone.running)
        phone.files.set(phone.running, `${phone.files.get(phone.running) ?? ''}${line}\n`)
    },
  }
  type Options = {
    ride: string
    from?: number
    keep?: string[]
    now: number
    quietly?: boolean
    stillMinutes?: number
  }
  await page.exposeFunction('phoneRecorderCall', (method: string, options: Options) => {
    const { ride, now } = options
    if (method === 'start') {
      phone.starts.push(options)
      if (phone.refuses) return { code: phone.refuses }
      if (phone.running === ride) return {}
      phone.running = ride
      phone.write(`E,${now},started,test`)
    } else if (method === 'stop' && phone.running === ride) {
      phone.write(`E,${now},stopped`)
      phone.running = null
    } else if (method === 'clear') {
      if (phone.running === ride) phone.running = null
      phone.files.delete(ride)
    } else if (method === 'tidy') {
      for (const id of phone.files.keys())
        if (!options.keep!.includes(id)) {
          if (phone.running === id) phone.running = null
          phone.files.delete(id)
        }
    } else if (method === 'keepGoing') {
      phone.keptGoing++
      phone.write(`E,${now},keepOn`)
    } else if (method === 'saver') return { stops: phone.saverStops }
    else if (method === 'read') {
      const text = phone.files.get(ride) ?? ''
      return { running: phone.running === ride, text: text.slice(options.from), next: text.length }
    }
    return {}
  })
  await page.addInitScript(() => {
    const { phoneRecorderCall } = window as unknown as {
      phoneRecorderCall: (method: string, options: object) => Promise<{ code?: string }>
    }
    Object.assign(window, {
      Capacitor: {
        isNativePlatform: () => true,
        nativePromise: async (plugin: string, method: string, options?: object) => {
          if (plugin !== 'PhoneRecorder') return {}
          const answer = await phoneRecorderCall(method, { ...options, now: Date.now() })
          if (answer.code) throw Object.assign(new Error(answer.code), { code: answer.code })
          return answer
        },
      },
    })
  })
  return phone
}
