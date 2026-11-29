import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '../i18n'
import { OfflineNotice } from './OfflineNotice'
import { useOnline } from './useOnline'

/** Simulates the phone losing or regaining its connection. */
function setOnline(online: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online })
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'))
  })
}

function Harness() {
  const online = useOnline()
  return <OfflineNotice offline={!online} />
}

describe('OfflineNotice', () => {
  afterEach(() => {
    // Back to the real navigator.onLine.
    delete (window.navigator as { onLine?: boolean }).onLine
  })

  it('says nothing while online', () => {
    render(<Harness />)
    expect(screen.getByRole('status')).toHaveTextContent(/^$/)
  })

  it('appears when the phone goes offline and disappears when it is back', () => {
    render(<Harness />)
    setOnline(false)
    expect(screen.getByRole('status')).toHaveTextContent("You're offline")
    setOnline(true)
    expect(screen.getByRole('status')).toHaveTextContent(/^$/)
  })

  it('speaks the current language', async () => {
    await i18n.changeLanguage('lv')
    render(<Harness />)
    setOnline(false)
    expect(screen.getByRole('status')).toHaveTextContent('Tu esi bezsaistē')
  })
})
