/**
 * P10F avec `prefers-reduced-motion: reduce` (fichier séparé : motion lit la préférence une fois par module).
 * P10G : cylindre immobile, exemples du champ en simple fondu, pas de dissolution. Génération : couleurs appliquées
 * sans glissement ; l'assemblage reste complet (simples fondus).
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ASSEMBLY_PACING } from '../features/create/assembly'
import { SCENE_PACING } from '../features/create/scene'
import { ONE_STEP } from '../features/create/stage'
import { fillAndCreate, pressEnter, stepTitle } from './generateForm'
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
  it('formulaire (P10G) : cylindre immobile, exemples en simple fondu (sans glissement), pas de dissolution', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    renderApp('/generate')
    await screen.findByRole('heading', { level: 1 })
    expect(screen.getByTestId('cylinder')).toHaveAttribute('data-state', 'still')
    expect(screen.getByTestId('vanish-placeholder')).toHaveTextContent('Corsica Ferries')
    // les exemples changent toujours, par un fondu : aucun déplacement vertical
    act(() => vi.advanceTimersByTime(ONE_STEP.placeholderMs))
    await waitFor(() => expect(screen.getByTestId('vanish-placeholder')).toHaveTextContent('Le Petit Café'))

    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    const input = screen.getByLabelText(stepTitle('name'))
    fireEvent.change(input, { target: { value: 'Hôtel' } })
    pressEnter(input)
    expect(screen.queryByTestId('vanish-canvas')).not.toBeInTheDocument()
    expect(getContext).not.toHaveBeenCalled()
    expect(await screen.findByLabelText(stepTitle('description'))).toHaveFocus()
  })

  it('génération : assemblage complet, couleurs appliquées, carte de validation sur le téléphone', async () => {
    Object.assign(SCENE_PACING, { minBeatMs: 0, liveMinBeatMs: 0 })
    Object.assign(ASSEMBLY_PACING, { liveGapMs: 0, demoGapMs: 0, paletteHoldMs: 0, fontHoldMs: 0, headlineHoldMs: 0, handoffHoldMs: 0 })
    renderApp('/generate?replay=instant')
    await screen.findByRole('heading', { level: 1 })
    await fillAndCreate()
    const card = await screen.findByRole('region', { name: 'Your app is ready for review' })
    const device = screen.getByTestId('scene-phone')
    expect(device).toContainElement(card)
    expect(device).toHaveAttribute('data-handoff', 'done')
    expect(device.querySelector<HTMLElement>('.gb-asm')!.style.getPropertyValue('--bp-primary')).toBe('#1F5E4B')
    expect(within(screen.getByTestId('real-phone')).getByRole('region', { name: /^Preview of your app/ })).toBeInTheDocument()
  })
})
