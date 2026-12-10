/**
 * P10F avec `prefers-reduced-motion: reduce` (fichier séparé : motion lit la préférence une fois par module).
 * Pas d'inclinaison, pas de carrousel animé (capture fixe), nom sans animation lettre par lettre, couleurs appliquées
 * sans glissement ; l'assemblage reste complet (simples fondus).
 */
import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ASSEMBLY_PACING } from '../features/create/assembly'
import { SCENE_PACING } from '../features/create/scene'
import { FORM_PHONE } from '../features/create/stage'
import { renderApp } from './render'

const PACING_DEFAULTS = { scene: { ...SCENE_PACING }, assembly: { ...ASSEMBLY_PACING } }

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion') || query.includes('pointer: fine'),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }))
})
afterEach(() => {
  vi.useRealTimers()
  Object.assign(SCENE_PACING, PACING_DEFAULTS.scene)
  Object.assign(ASSEMBLY_PACING, PACING_DEFAULTS.assembly)
})

describe('prefers-reduced-motion', () => {
  it('formulaire : capture fixe, pas d’inclinaison (même avec une souris), nom affiché sans animation', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    renderApp('/generate')
    await screen.findByRole('heading', { level: 1 })
    const phone = screen.getByTestId('form-phone')
    expect(phone).toHaveAttribute('data-tilt', 'off')
    expect(screen.getByTestId('carousel-shot')).toHaveAttribute('data-index', '0')
    act(() => vi.advanceTimersByTime(FORM_PHONE.intervalMs * 3))
    expect(screen.getByTestId('carousel-shot')).toHaveAttribute('data-index', '0')

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Hôtel' } })
    const title = await screen.findByTestId('phone-app-name')
    expect(title).toHaveTextContent('Hôtel')
    expect(title.children).toHaveLength(0)
  })

  it('génération : assemblage complet, couleurs appliquées, carte de validation sur le téléphone', async () => {
    Object.assign(SCENE_PACING, { minBeatMs: 0, liveMinBeatMs: 0 })
    Object.assign(ASSEMBLY_PACING, { liveGapMs: 0, demoGapMs: 0, paletteHoldMs: 0, fontHoldMs: 0, headlineHoldMs: 0, handoffHoldMs: 0 })
    renderApp('/generate?replay=instant')
    await screen.findByRole('heading', { level: 1 })
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Hôtel' } })
    fireEvent.click(screen.getByRole('button', { name: 'Generate my app' }))
    const card = await screen.findByRole('region', { name: 'Your app is ready for review' })
    const device = screen.getByTestId('scene-phone')
    expect(device).toContainElement(card)
    expect(device).toHaveAttribute('data-handoff', 'done')
    expect(device.querySelector<HTMLElement>('.gb-asm')!.style.getPropertyValue('--bp-primary')).toBe('#1F5E4B')
    expect(within(screen.getByTestId('real-phone')).getByRole('region', { name: /^Preview of your app/ })).toBeInTheDocument()
  })
})
