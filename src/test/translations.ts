import type { Translation } from '../i18n/languages'

/** Every language file at once, for the tests: the app itself loads only the one it shows. */
const files = import.meta.glob<Translation>('../i18n/*.json', { eager: true, import: 'default' })

export const resources: Record<string, { translation: Translation }> = Object.fromEntries(
  Object.entries(files).map(([path, translation]) => [
    path.replace(/^.*\//, '').replace(/\.json$/, ''),
    { translation },
  ]),
)
