import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import { UpdatePrompt } from './UpdatePrompt'

describe('UpdatePrompt', () => {
  it('shows nothing until a new version is ready', () => {
    render(<UpdatePrompt open={false} onReload={vi.fn()} onLater={vi.fn()} />)
    expect(screen.queryByRole('region', { name: 'App update' })).toBeNull()
  })

  it('offers Reload and Later', () => {
    const onReload = vi.fn()
    const onLater = vi.fn()
    render(<UpdatePrompt open onReload={onReload} onLater={onLater} />)

    const prompt = screen.getByRole('region', { name: 'App update' })
    expect(prompt).toHaveTextContent('A new version of RoadKin is ready.')
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(onReload).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Later' }))
    expect(onLater).toHaveBeenCalledTimes(1)
  })

  it('speaks the current language', async () => {
    await i18n.changeLanguage('lv')
    render(<UpdatePrompt open onReload={vi.fn()} onLater={vi.fn()} />)
    expect(screen.getByRole('region', { name: 'Lietotnes atjauninājums' })).toHaveTextContent(
      'Ir pieejama jauna RoadKin versija.',
    )
    expect(screen.getByRole('button', { name: 'Pārlādēt' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vēlāk' })).toBeInTheDocument()
  })
})
