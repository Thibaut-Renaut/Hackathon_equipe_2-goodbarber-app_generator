/**
 * P10F avec `prefers-reduced-motion: reduce` (fichier séparé : motion lit la préférence une fois par module).
 * P10G : cylindre immobile, exemples du champ et texte validé en simple fondu. Génération : couleurs appliquées
 * sans glissement ; l'assemblage reste complet (simples fondus) ; images posées en fondu, sans vol.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ASSEMBLY_PACING } from '../features/create/assembly'
import { SCENE_PACING } from '../features/create/scene'
import { ONE_STEP } from '../features/create/stage'
import { fillAndCreate, pressEnter, stepTitle } from './generateForm'
import { renderApp, preload } from './render'
import { stubPhoneLayout } from './phoneLayout'
import { EXAMPLE_SCENARIO } from '../data/exampleScenario'

// pages et téléphone chargés à la demande : importés avant les tests (voir preload dans render.tsx)
beforeAll(preload.generate)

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
  it('formulaire (P10G) : cylindre immobile, exemples et texte validé en simple fondu (sans glissement)', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    renderApp('/generate')
    await screen.findByRole('heading', { level: 1 })
    expect(screen.getByTestId('cylinder')).toHaveAttribute('data-state', 'still')
    expect(screen.getByTestId('step-placeholder')).toHaveTextContent('Corsica Ferries')
    // les exemples changent toujours, par un fondu : aucun déplacement vertical
    act(() => vi.advanceTimersByTime(ONE_STEP.placeholderMs))
    await waitFor(() => expect(screen.getByTestId('step-placeholder')).toHaveTextContent('Le Petit Café'))

    // validation : simple fondu du texte, sans glissement
    const input = screen.getByRole('textbox', { name: stepTitle('name') })
    fireEvent.change(input, { target: { value: 'Hôtel' } })
    pressEnter(input)
    expect(screen.getByTestId('step-field')).toHaveClass('is-leaving', 'is-reduced')
    expect(document.querySelector('canvas')).toBeNull()
    expect(await screen.findByRole('textbox', { name: stepTitle('description') })).toHaveFocus()
  })

  it('génération : assemblage complet, couleurs appliquées, images posées en fondu (aucun vol), carte de validation à côté du téléphone', async () => {
    EXAMPLE_SCENARIO.current = 'photos'
    const restoreLayout = stubPhoneLayout()
    const flights: string[] = []
    const observer = new MutationObserver(() => {
      for (const node of document.querySelectorAll('[data-testid="flying-image"]')) flights.push(node.getAttribute('data-asset') ?? '')
    })
    observer.observe(document.body, { subtree: true, childList: true })
    Object.assign(SCENE_PACING, { minBeatMs: 0, liveMinBeatMs: 0 })
    Object.assign(ASSEMBLY_PACING, { liveGapMs: 0, demoGapMs: 0, paletteHoldMs: 0, fontHoldMs: 0, headlineHoldMs: 0, handoffHoldMs: 0, imagesHoldMs: 0 })
    renderApp('/generate?replay=instant')
    await screen.findByRole('heading', { level: 1 })
    await fillAndCreate()
    const card = await screen.findByRole('region', { name: 'Votre app est prête à être vérifiée' }, { timeout: 5000 })
    observer.disconnect()
    restoreLayout()
    // logs (P10I) : simple remplacement du texte, aucun glissement vertical
    for (const line of document.querySelectorAll<HTMLElement>('.gb-live-log-line')) expect(line.style.transform).not.toMatch(/translateY\((?!0)/)
    expect(screen.getByTestId('live-log-current')).toBeInTheDocument()
    const device = screen.getByTestId('scene-phone')
    expect(device).not.toContainElement(card)
    // images posées à leur place par simple fondu : aucune image en vol
    expect(within(device).getAllByTestId('assembly-image').map((image) => image.getAttribute('data-asset'))).toEqual(['asset_hero', 'asset_beach'])
    expect(flights).toEqual([])
    await waitFor(() => expect(screen.queryByTestId('image-thumbs')).not.toBeInTheDocument())
    expect(device).toHaveAttribute('data-handoff', 'done')
    expect(device.querySelector<HTMLElement>('.gb-asm')!.style.getPropertyValue('--bp-primary')).toBe('#1F5E4B')
    expect(within(screen.getByTestId('real-phone')).getByRole('region', { name: /^Aperçu de votre app/ })).toBeInTheDocument()
  })
})
