import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import i18n, { loadLanguage } from '.'
import { useTextsIn } from './useTextsIn'

afterEach(() => loadLanguage('lv'))

it("is never empty: the rider's language until the contact's has loaded", async () => {
  i18n.removeResourceBundle('lv', 'translation')
  const { result } = renderHook(() => useTextsIn(['lv']))
  expect(result.current('lv')('contacts.sos.title')).toBe(
    i18n.getFixedT('en')('contacts.sos.title'),
  )
  await act(() => loadLanguage('lv'))
  const latvian = i18n.getFixedT('lv')('contacts.sos.title')
  expect(latvian).not.toBe(i18n.getFixedT('en')('contacts.sos.title'))
  expect(result.current('lv')('contacts.sos.title')).toBe(latvian)
})
