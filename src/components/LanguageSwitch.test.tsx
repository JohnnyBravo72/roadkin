import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LANGUAGE_STORAGE_KEY } from '../i18n/language'
import { LanguageSwitch } from './LanguageSwitch'
import { ToastProvider } from './toast/ToastProvider'

function renderSwitch(labelledBy?: string) {
  return render(
    <ToastProvider>
      <span id="lang-label">Language</span>
      <LanguageSwitch labelledBy={labelledBy} />
    </ToastProvider>,
  )
}

describe('LanguageSwitch', () => {
  it('offers every language by code and name, with the current one pressed', () => {
    renderSwitch()
    const group = screen.getByRole('group', { name: 'Language' })
    const en = within(group).getByRole('button', { name: 'EN English' })
    const lv = within(group).getByRole('button', { name: 'LV Latviešu' })

    expect(en).toHaveAttribute('aria-pressed', 'true')
    expect(lv).toHaveAttribute('aria-pressed', 'false')
    // Each option is spoken in its own language.
    expect(lv).toHaveAttribute('lang', 'lv')
  })

  it('switches, remembers the choice and confirms in the new language', async () => {
    renderSwitch()
    fireEvent.click(screen.getByRole('button', { name: 'LV Latviešu' }))

    await waitFor(() => expect(document.documentElement.lang).toBe('lv'))
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('lv')
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Valoda: latviešu'))
    // The group label follows the language too.
    const group = screen.getByRole('group', { name: 'Valoda' })
    expect(within(group).getByRole('button', { name: 'LV Latviešu' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('can be labelled by a visible label', () => {
    renderSwitch('lang-label')
    expect(screen.getByRole('group', { name: 'Language' })).toHaveAttribute(
      'aria-labelledby',
      'lang-label',
    )
  })
})
