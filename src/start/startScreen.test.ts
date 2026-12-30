import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startParts, usedTokens } from '../../scripts/startScreen'
import { DEFAULT_LANGUAGE, LANGUAGE_CODES, LANGUAGES } from '../i18n/languages'
import { pickInitialLanguage } from '../i18n/language'
import { INTRO_SEEN_STORAGE_KEY } from '../features/onboarding/introSeen'
import { GUEST_STORAGE_KEY } from '../features/auth/guest'
import { LANGUAGE_STORAGE_KEY } from '../i18n/language'
import { sessionStorageKey } from '../lib/supabase'
import { resources } from '../test/translations'
import { handOverStart, startSlide } from './startScreen'

/** The page as a phone gets it: the markup and its script, run in this order. */
function open({ language = 'en-US', path = '/' } = {}) {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(language)
  window.history.replaceState(null, '', path)
  const parts = startParts({
    base: '/',
    sessionKey: sessionStorageKey(),
    photo: (name) => `/${name}.webp`,
    chunk: () => null,
  })
  document.body.innerHTML = `${parts.markup}<div id="root"></div>`
  new Function(parts.script.replace(/^<script>|<\/script>$/g, ''))()
  return document.getElementById('start')!
}
const shown = (selector: string) => {
  const element = document.querySelector<HTMLElement>(`#start ${selector}`)
  return element && !element.closest('[hidden]') ? element : null
}
const press = (selector: string) => shown(selector)!.click()

beforeEach(() => {
  localStorage.clear()
})
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
  delete window.roadkinStart
  window.history.replaceState(null, '', '/')
})

describe('the first screen inside index.html', () => {
  it('shows the intro on a first visit, in the phone’s language', () => {
    const start = open({ language: 'lv-LV' })
    expect(start.lang).toBe('lv')
    expect(shown('h1')).toHaveTextContent(resources.lv.translation.intro.rideTogether.title)
    expect(shown('.start-skip')).toHaveTextContent(resources.lv.translation.intro.skip)
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBeNull()
  })

  it('picks the language by the same rule as the app', () => {
    for (const phone of ['lv', 'ru-RU', 'en-GB', 'de-DE', 'et', '']) {
      for (const saved of [null, 'ru', 'xx']) {
        localStorage.clear()
        if (saved) localStorage.setItem(LANGUAGE_STORAGE_KEY, saved)
        const start = open({ language: phone })
        expect(start.lang, `${phone} ${saved}`).toBe(pickInitialLanguage(saved, LANGUAGE_CODES))
      }
    }
  })

  it('goes through the slides, and the app carries on from the same one', () => {
    open()
    press('.start-next')
    expect(shown('h1')).toHaveTextContent('Turn rides into quests')
    expect(startSlide()).toBe(1)
    press('.start-next')
    expect(shown('.start-skip')).toBeNull()
    press('.start-next')
    expect(localStorage.getItem(INTRO_SEEN_STORAGE_KEY)).toBe('1')
    expect(shown('.start-next')).toHaveAttribute('aria-busy', 'true')
  })

  it('switches the language, and remembers it for the app', () => {
    open()
    press('.start-lang [lang="ru"]')
    expect(shown('h1')).toHaveTextContent(resources.ru.translation.intro.rideTogether.title)
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('ru')
  })

  it('says "Opening…" for a shared link and on a phone that knows RoadKin', () => {
    open({ path: '/quest/1' })
    expect(shown('h1')).toBeNull()
    expect(shown('.start-state')).toHaveTextContent('Opening…')
    expect(document.querySelector('.start-opening')).not.toHaveClass('is-late')
    for (const key of [INTRO_SEEN_STORAGE_KEY, GUEST_STORAGE_KEY, sessionStorageKey()]) {
      localStorage.clear()
      localStorage.setItem(key, '1')
      open()
      expect(shown('.start-state'), key).toHaveTextContent('Opening…')
      expect(document.querySelector('.start-opening'), key).toHaveClass('is-late')
    }
  })

  it('says so when the app itself does not arrive', () => {
    open()
    const script = document.body.appendChild(document.createElement('script'))
    script.dispatchEvent(new Event('error'))
    expect(shown('.start-state')).toHaveTextContent("RoadKin didn't load. Check your connection.")
    expect(shown('.start-again')).toHaveTextContent('Try again')
  })

  it('leaves once the app shows a heading', async () => {
    open()
    const root = document.getElementById('root')!
    handOverStart(root)
    root.appendChild(document.createElement('div'))
    await Promise.resolve()
    expect(document.getElementById('start')).not.toBeNull()
    root.appendChild(document.createElement('h1'))
    await Promise.resolve()
    expect(document.getElementById('start')).toBeNull()
  })

  it('refuses a token that is not in tokens.css', () => {
    expect(() => usedTokens('a{color:var(--nope)}', ':root { --night: #000; }')).toThrow('--nope')
  })
})

it('every language file is in the list, under its own name', () => {
  expect(Object.keys(resources).sort()).toEqual([...LANGUAGE_CODES].sort())
  expect(LANGUAGES[0].code).toBe(DEFAULT_LANGUAGE)
  for (const { code, name } of LANGUAGES) {
    expect(resources[code].translation.language.name).toBe(name)
  }
})
