import 'i18next'
import type en from './en.json'

// Type-checks every t('…') key against en.json: a typo or a missing key fails `tsc`.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation'
    resources: { translation: typeof en }
  }
}
