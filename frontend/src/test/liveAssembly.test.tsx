/**
 * P10F : téléphone vivant du formulaire et assemblage en direct de /generate.
 * Mouvement normal (prefers-reduced-motion non demandé) ; le cas réduit est dans liveAssemblyReduced.test.tsx
 * (motion lit la préférence une fois par module : un fichier par préférence).
 */
import { act, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EventSourceLike } from '../api/events'
import {
  applyRevealStep,
  ASSEMBLY_PACING,
  assemblyData,
  assemblyHeadline,
  assemblyLogo,
  assemblySections,
  assemblyTheme,
  brandSwatches,
  INITIAL_REVEAL,
  MAX_SOURCE_CARDS,
  nextRevealStep,
  sourceCards,
  type Reveal,
  type RevealStep,
} from '../features/create/assembly'
import { CLIENT_CAPABILITIES } from '../features/create/capabilities'
import { SCENE_PACING, siteDomain } from '../features/create/scene'
import { FORM_PHONE, LONG_WAIT } from '../features/create/stage'
import { useLongWait } from '../features/create/useLongWait'
import { deriveRunState, type LiveSource } from '../features/run/derive'
import { fixtures } from '../fixtures'
import { DEMO_RUN_SCENARIO } from '../fixtures/scenarios/demoRun'
import type { AppBlueprint, AssetInventory, BrandDesign, WorkflowEvent } from '../types/generated'
import { renderApp } from './render'

/** Media queries : mouvement normal, souris (inclinaison possible). */
function stubMedia({ reduce = false, fine = true } = {}) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion') ? reduce : query.includes('pointer: fine') ? fine : false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }))
}

const PACING_DEFAULTS = { scene: { ...SCENE_PACING }, assembly: { ...ASSEMBLY_PACING }, wait: { ...LONG_WAIT } }
function fastPacing() {
  Object.assign(SCENE_PACING, { minBeatMs: 0, liveMinBeatMs: 0 })
  Object.assign(ASSEMBLY_PACING, { liveGapMs: 0, demoGapMs: 0, paletteHoldMs: 0, fontHoldMs: 0, headlineHoldMs: 0, handoffHoldMs: 0 })
}
function restorePacing() {
  Object.assign(SCENE_PACING, PACING_DEFAULTS.scene)
  Object.assign(ASSEMBLY_PACING, PACING_DEFAULTS.assembly)
  Object.assign(LONG_WAIT, PACING_DEFAULTS.wait)
}

const brand = fixtures.brandDesign as BrandDesign
const blueprint = fixtures.appBlueprint as AppBlueprint
const inventory = fixtures.assetInventory as AssetInventory

/* ——— Fonctions pures ——— */

describe('assemblage : données (fonctions pures)', () => {
  const liveSource = (key: string, domain: string | undefined, extra: Partial<LiveSource> = {}): LiveSource => ({
    key,
    sourceId: key,
    url: domain ? `https://${domain}/` : undefined,
    domain,
    displayName: undefined,
    sourceType: undefined,
    discoveryMethod: undefined,
    status: 'discovered',
    officiality: undefined,
    relevance: undefined,
    reason: undefined,
    seq: 1,
    ...extra,
  })

  it('sources : domaine sans www, type du registre, rejetées exclues (événement ou registre), sans doublon', () => {
    const run = deriveRunState(DEMO_RUN_SCENARIO)
    const cards = sourceCards(run.liveSources, fixtures.sourceRegistry as never)
    expect(cards.map((card) => [card.domain, card.typeLabel])).toEqual([
      ['jardins-du-golfe.example', 'Website'],
      ['data.corsica', 'Open data'],
    ])
    const extra = sourceCards(
      [liveSource('a', 'www.a.example'), liveSource('b', 'a.example'), liveSource('c', 'c.example', { status: 'rejected' }), liveSource('d', undefined), liveSource('e', 'e.example', { sourceType: 'other' })],
      null,
    )
    expect(extra.map((card) => card.domain)).toEqual(['a.example', 'e.example'])
    expect(extra[1].typeLabel).toBeNull()
  })

  it('charte : pastilles hexadécimales du mobile_theme ; thème du blueprint prioritaire, sinon celui de la charte', () => {
    expect(brandSwatches(brand)).toEqual([
      { role: 'primary', value: '#1F5E4B' },
      { role: 'background', value: '#FAF7F2' },
      { role: 'text', value: '#222222' },
    ])
    expect(brandSwatches(null)).toEqual([])
    const fromBrand = assemblyTheme(brand, null)
    expect(fromBrand?.roles.primary).toBe('#1F5E4B')
    expect(fromBrand?.fonts.heading).toMatchObject({ family: 'Playfair Display', fallback: 'serif' })
    const fromBlueprint = assemblyTheme(brand, { ...blueprint, theme: { ...blueprint.theme, colors: { ...blueprint.theme.colors, primary: '#123456' } } })
    expect(fromBlueprint?.roles.primary).toBe('#123456')
    expect(assemblyTheme(null, null)).toBeNull()
  })

  it('logo : affichable seulement s’il est dans l’inventaire, téléchargé et réutilisable ; texte alternatif de l’inventaire', () => {
    expect(assemblyLogo(brand, null, inventory)).toMatchObject({ asset: { asset_id: 'asset_logo' }, alt: 'Les Jardins du Golfe' })
    expect(assemblyLogo(brand, null, null)).toBeNull()
    const notDownloaded = { ...inventory, assets: inventory.assets.map((asset) => ({ ...asset, download_status: 'failed' as const })) }
    expect(assemblyLogo(brand, null, notDownloaded as AssetInventory)).toBeNull()
    const noLogo = { ...brand, logos: { ...brand.logos, primary_logo_ref: null } }
    expect(assemblyLogo(noLogo as BrandDesign, null, inventory)).toBeNull()
  })

  it('phrase d’accueil entre guillemets seulement si elle est reprise telle quelle ; rubriques dans l’ordre de la navigation', () => {
    expect(assemblyHeadline(blueprint)).toEqual({ text: "Face au golfe d'Ajaccio", quoted: false })
    expect(assemblyHeadline({ ...blueprint, home: { ...blueprint.home, headline_origin: 'existing' } })?.quoted).toBe(true)
    expect(assemblyHeadline(null)).toBeNull()
    expect(assemblySections(blueprint).map((section) => section.label)).toEqual(['Accueil', 'Chambres', 'À découvrir', 'Contact'])
  })

  it('site saisi : domaine sans www, rien si l’adresse est illisible', () => {
    expect(siteDomain('https://www.corsica-ferries.fr/')).toBe('corsica-ferries.fr')
    expect(siteDomain(null)).toBeNull()
    expect(siteDomain('https://localhost/')).toBeNull()
  })
})

describe('assemblage : ordre de révélation', () => {
  const data = assemblyData({
    sources: deriveRunState(DEMO_RUN_SCENARIO).liveSources,
    registry: null,
    brand,
    blueprint,
    inventory,
    introName: 'Hôtel',
    syncCount: 2,
  })

  /** Déroule les étapes (canal téléphone, puis la phrase qui rejoint l'accueil dès qu'elle est en grand). */
  function run(gates: { stepIndex: number; phoneReady: boolean }): { kinds: string[]; reveal: Reveal } {
    let reveal = INITIAL_REVEAL
    const kinds: string[] = []
    for (let i = 0; i < 40; i += 1) {
      const pending = (['sources', 'phone', 'dock'] as RevealStep['channel'][]).map((channel) => nextRevealStep(reveal, data, gates, channel)).filter(Boolean) as RevealStep[]
      // jamais plus de 3 éléments en mouvement : un par canal
      expect(pending.length).toBeLessThanOrEqual(3)
      if (pending.length === 0) break
      for (const step of pending) {
        reveal = applyRevealStep(reveal, step)
        kinds.push(step.kind)
      }
    }
    return { kinds, reveal }
  }

  it('charte → police → logo → phrase → rubriques une à une → relais, quand le BlueprintPhone est prêt', () => {
    const { kinds, reveal } = run({ stepIndex: 3, phoneReady: true })
    expect(kinds.filter((kind) => kind !== 'source')).toEqual([
      'palette-shown',
      'palette-applied',
      'font-shown',
      'font-applied',
      'logo',
      'headline-big',
      // la phrase rejoint l'accueil (canal à part) pendant que la première rubrique se pose
      'section',
      'headline-docked',
      'section',
      'section',
      'section',
      'handoff',
    ])
    expect(reveal).toMatchObject({ sources: 2, palette: 'applied', font: 'applied', logo: true, headline: 'docked', sections: 4, handoff: true })
  })

  it('pas de relais tant que le BlueprintPhone n’est pas prêt ; rien côté téléphone avant l’étape Design ; rien après un échec', () => {
    expect(run({ stepIndex: 3, phoneReady: false }).reveal.handoff).toBe(false)
    expect(run({ stepIndex: 1, phoneReady: true }).reveal).toMatchObject({ sources: 2, palette: 'hidden', sections: 0 })
    expect(run({ stepIndex: -1, phoneReady: true }).reveal).toEqual(INITIAL_REVEAL)
  })

  it('donnée absente : l’élément est sauté, sans blocage (pas de charte, pas de logo, pas de phrase)', () => {
    const partial = { ...data, swatches: [], logo: null, headline: null, fontName: null }
    let reveal = INITIAL_REVEAL
    const kinds: string[] = []
    for (let step = nextRevealStep(reveal, partial, { stepIndex: 3, phoneReady: true }, 'phone'); step; step = nextRevealStep(reveal, partial, { stepIndex: 3, phoneReady: true }, 'phone')) {
      reveal = applyRevealStep(reveal, step)
      kinds.push(step.kind)
    }
    expect(kinds).toEqual(['palette-applied', 'section', 'section', 'section', 'section', 'handoff'])
  })
})

describe('attente longue (faux minuteurs)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    LONG_WAIT.afterMs = 60_000
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('message après 60 s d’attente active, retiré quand l’attente s’arrête', () => {
    const { result, rerender } = renderHook(({ active }: { active: boolean }) => useLongWait(active), { initialProps: { active: true } })
    act(() => vi.advanceTimersByTime(59_999))
    expect(result.current).toBe(false)
    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toBe(true)
    rerender({ active: false })
    expect(result.current).toBe(false)
    rerender({ active: true })
    expect(result.current).toBe(false)
  })

  it('prévenir par e-mail : capacité désactivée tant que le backend n’envoie pas d’e-mail', () => {
    expect(CLIENT_CAPABILITIES.emailWhenReady).toBe(false)
  })
})

/* ——— Formulaire ——— */

describe('téléphone du formulaire', () => {
  beforeEach(() => {
    stubMedia()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const shot = () => screen.getByTestId('carousel-shot')
  const formPhone = () => screen.getByTestId('form-phone')

  it('au repos, le carrousel fait défiler les captures GoodBarber (une toutes les ~3 s) ; inclinaison à la souris', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    renderApp('/generate')
    await screen.findByRole('heading', { level: 1, name: 'Tell us who you are' })
    expect(formPhone()).toHaveAttribute('data-mode', 'carousel')
    expect(formPhone()).toHaveAttribute('data-tilt', 'on')
    expect(shot()).toHaveAttribute('data-index', '0')
    act(() => vi.advanceTimersByTime(FORM_PHONE.intervalMs))
    await waitFor(() => expect(shot()).toHaveAttribute('data-index', '1'))
    act(() => vi.advanceTimersByTime(FORM_PHONE.intervalMs))
    await waitFor(() => expect(shot()).toHaveAttribute('data-index', '2'))
    expect(shot().getAttribute('src')).toMatch(/^\/gb-create\/previews\/\d+\.webp$/)
    // décoratif pour les lecteurs d'écran : un résumé textuel suffit
    expect(shot()).toHaveAttribute('alt', '')
    expect(screen.getByTestId('form-phone-summary')).toHaveTextContent('Examples of apps made with GoodBarber')
    expect(FORM_PHONE.maxTiltDeg).toBeLessThanOrEqual(8)
  })

  it('un nom arrête le carrousel et s’affiche dans le header à chaque frappe, sans recréer les lettres déjà là ; vider relance', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    renderApp('/generate')
    await screen.findByRole('heading', { level: 1 })
    const name = screen.getByLabelText('Name')

    fireEvent.change(name, { target: { value: 'H' } })
    expect(formPhone()).toHaveAttribute('data-mode', 'name')
    const title = await screen.findByTestId('phone-app-name')
    expect(title).toHaveTextContent('H')
    const firstLetter = title.firstElementChild
    for (const value of ['Hô', 'Hôt', 'Hôte', 'Hôtel']) {
      fireEvent.change(name, { target: { value } })
      expect(screen.getByTestId('phone-app-name')).toHaveTextContent(value)
    }
    // pas de clignotement : la première lettre est le même nœud depuis la première frappe
    expect(screen.getByTestId('phone-app-name').firstElementChild).toBe(firstLetter)
    // collage d'un texte long, puis effacement d'une partie : le header suit, sans reste
    fireEvent.change(name, { target: { value: 'Hôtel Les Jardins du Golfe' } })
    expect(screen.getByTestId('phone-app-name')).toHaveTextContent('Hôtel Les Jardins du Golfe')
    fireEvent.change(name, { target: { value: 'Hôtel Les' } })
    expect(screen.getByTestId('phone-app-name').textContent).toBe('Hôtel Les')
    // le carrousel est arrêté : pas de capture, aucun changement
    act(() => vi.advanceTimersByTime(FORM_PHONE.intervalMs * 3))
    expect(screen.queryByTestId('carousel-shot')).not.toBeInTheDocument()
    expect(screen.getByTestId('form-phone-summary')).toHaveTextContent('Your app: Hôtel Les')

    // vider le champ relance le carrousel
    fireEvent.change(name, { target: { value: '   ' } })
    expect(formPhone()).toHaveAttribute('data-mode', 'carousel')
    await waitFor(() => expect(screen.getByTestId('carousel-shot')).toBeInTheDocument())
    const before = screen.getByTestId('carousel-shot').getAttribute('data-index')
    act(() => vi.advanceTimersByTime(FORM_PHONE.intervalMs))
    await waitFor(() => expect(screen.getByTestId('carousel-shot').getAttribute('data-index')).not.toBe(before))
  })

  it('site renseigné : domaine affiché en petit sous le nom, sans requête réseau ; rien si l’adresse est invalide', async () => {
    renderApp('/generate')
    await screen.findByRole('heading', { level: 1 })
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Corsica Ferries' } })
    expect(screen.queryByTestId('phone-app-domain')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Website'), { target: { value: 'www.corsica-ferries.fr' } })
    expect(await screen.findByTestId('phone-app-domain')).toHaveTextContent('corsica-ferries.fr')
    fireEvent.change(screen.getByLabelText('Website'), { target: { value: 'pas une url' } })
    expect(screen.queryByTestId('phone-app-domain')).not.toBeInTheDocument()
    // aucune requête : seul le contrôle de santé du backend (stub de test) a pu appeler fetch
    const calls = vi.mocked(fetch).mock.calls.map(([url]) => String(url))
    expect(calls.filter((url) => !url.endsWith('/api/health'))).toEqual([])
  })

  it('sans souris (écran tactile) : pas d’inclinaison', async () => {
    stubMedia({ fine: false })
    renderApp('/generate')
    await screen.findByRole('heading', { level: 1 })
    expect(formPhone()).toHaveAttribute('data-tilt', 'off')
  })
})

/* ——— Génération, mode Exemples ——— */

/** Note, à chaque changement du DOM, l'état de la scène (sources, pastilles, phrase, rubriques, relais). */
function recordScene() {
  const seen = { chips: new Set<string>(), maxChips: 0, swatches: new Set<string>(), bigHeadlines: new Set<string>(), sectionCounts: [] as number[], fonts: new Set<string>() }
  const note = () => {
    const chips = [...document.querySelectorAll('[data-testid="source-chip"]')]
    seen.maxChips = Math.max(seen.maxChips, chips.length)
    for (const chip of chips) seen.chips.add(chip.querySelector('.gb-scene-chip-domain')?.textContent ?? '')
    for (const swatch of document.querySelectorAll('[data-testid="swatch"]')) seen.swatches.add(swatch.getAttribute('data-color') ?? '')
    for (const node of document.querySelectorAll('[data-testid="big-headline"]')) seen.bigHeadlines.add(node.textContent ?? '')
    for (const node of document.querySelectorAll('[data-testid="font-name"]')) seen.fonts.add(node.textContent ?? '')
    const count = document.querySelectorAll('[data-testid="assembly-sections"] li').length
    if (seen.sectionCounts.at(-1) !== count) seen.sectionCounts.push(count)
  }
  const observer = new MutationObserver(note)
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
  return { seen, stop: () => observer.disconnect() }
}

describe('génération en mode Exemples : l’app s’assemble avec les vraies données', () => {
  beforeEach(() => {
    stubMedia()
    fastPacing()
  })
  afterEach(restorePacing)

  it('sources, charte, police, phrase d’accueil, rubriques dans l’ordre, relais, validation puis écran de fin', async () => {
    // rejeu instantané : les phrases gardent un peu de temps (les cartes de sources n'existent qu'aux étapes Research et Design)
    SCENE_PACING.minBeatMs = 150
    renderApp('/generate?replay=instant')
    await screen.findByRole('heading', { level: 1 })
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Hôtel Les Jardins du Golfe' } })
    const recorder = recordScene()
    fireEvent.click(screen.getByRole('button', { name: 'Generate my app' }))

    // le téléphone est au centre dès le lancement, vide, avec le nom saisi dans le header
    const device = await screen.findByTestId('scene-phone')
    expect(within(device).getByTestId('device-iphone')).toBeInTheDocument()

    const card = await screen.findByRole('region', { name: 'Your app is ready for review' })
    // la carte de validation est posée sur le téléphone déjà assemblé (le BlueprintPhone a pris le relais)
    expect(screen.getByTestId('scene-phone')).toContainElement(card)
    expect(screen.getByTestId('scene-phone')).toHaveAttribute('data-handoff', 'done')
    const real = screen.getByTestId('real-phone')
    expect(real).not.toHaveAttribute('aria-hidden')
    expect(screen.getByTestId('assembly-screen')).toHaveAttribute('aria-hidden', 'true')
    expect(within(real).getByRole('region', { name: `Preview of your app “${blueprint.app_identity.name}”` })).toBeInTheDocument()

    // sources : domaines retenus, jamais la source rejetée, 6 au plus
    expect([...recorder.seen.chips]).toEqual(['jardins-du-golfe.example', 'data.corsica'])
    expect(recorder.seen.maxChips).toBeLessThanOrEqual(MAX_SOURCE_CARDS)
    // charte : pastilles de brand_design, puis couleurs et police du thème dans le téléphone
    expect([...recorder.seen.swatches]).toEqual(['#1F5E4B', '#FAF7F2', '#222222'])
    expect([...recorder.seen.fonts]).toEqual(['FontPlayfair Display'])
    const assembled = screen.getByTestId('scene-phone').querySelector<HTMLElement>('.gb-asm')!
    expect(assembled.style.getPropertyValue('--bp-primary')).toBe('#1F5E4B')
    expect(assembled.style.getPropertyValue('--bp-font-heading')).toBe('"Playfair Display", serif')
    // phrase d'accueil (origine « adapted » : sans guillemets), montrée en grand puis posée dans l'accueil
    expect([...recorder.seen.bigHeadlines]).toEqual(["Face au golfe d'Ajaccio"])
    expect(screen.getByTestId('assembly-headline')).toHaveTextContent("Face au golfe d'Ajaccio")
    // rubriques posées une à une, dans l'ordre de la navigation
    expect(recorder.seen.sectionCounts.filter((count) => count > 0)).toEqual([1, 2, 3, 4])
    expect([...screen.getByTestId('assembly-sections').querySelectorAll('li')].map((item) => item.textContent)).toEqual(['Accueil', 'Chambres', 'À découvrir', 'Contact'])
    // mode Exemples : logo jamais servi → pas d'image, le nom reste en texte, sans emplacement vide
    expect(screen.queryByTestId('assembly-logo')).not.toBeInTheDocument()
    expect(screen.getByTestId('assembly-name')).toHaveTextContent(blueprint.app_identity.name)
    // résumé textuel pour les lecteurs d'écran (les éléments animés sont décoratifs)
    expect(screen.getByTestId('assembly-summary')).toHaveTextContent('2 sources found. Colors and font applied')

    fireEvent.click(within(card).getByRole('button', { name: 'Looks good' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Your app is ready' })).toBeInTheDocument()
    recorder.stop()
    // opérations GoodBarber réelles : comptées dans la ligne secondaire et l'indicateur discret du téléphone
    await waitFor(() => expect(screen.getByTestId('sync-indicator')).toHaveAttribute('data-count', '2'))
    // fin : téléphone mis en valeur, deux actions
    expect(screen.getByTestId('scene-phone')).toHaveClass('is-highlighted')
    expect(screen.getByRole('button', { name: 'Open my app in GoodBarber' })).toBeDisabled()
    expect(screen.getByRole('link', { name: 'See how it was built' })).toBeInTheDocument()
    // les cartes de sources se sont effacées quand la construction a commencé
    expect(screen.queryAllByTestId('source-chip')).toHaveLength(0)
    // aucun champ e-mail, jamais
    expect(document.querySelector('input[type="email"]')).toBeNull()
  })

  it('x4 : même assemblage, au rythme du lecteur de scénario', async () => {
    Object.assign(SCENE_PACING, { minBeatMs: 0 })
    renderApp('/generate?replay=x4')
    await screen.findByRole('heading', { level: 1 })
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Hôtel' } })
    fireEvent.click(screen.getByRole('button', { name: 'Generate my app' }))
    // le scénario x4 dure ~40 s de temps simulé ; on vérifie seulement le début de l'assemblage (sources)
    await waitFor(() => expect(screen.getAllByTestId('source-chip').length).toBeGreaterThan(0), { timeout: 4000 })
    expect(screen.queryByText('jardins-du-golfe-paris.example')).not.toBeInTheDocument()
  })

  it('attente longue : message calme sous la phrase, sans champ e-mail', async () => {
    LONG_WAIT.afterMs = 20
    renderApp('/generate?replay=x1')
    await screen.findByRole('heading', { level: 1 })
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Hôtel' } })
    fireEvent.click(screen.getByRole('button', { name: 'Generate my app' }))
    expect(await screen.findByTestId('long-wait')).toHaveTextContent('This can take a few minutes. Your app keeps building, you can leave this tab open.')
    expect(document.querySelector('input[type="email"]')).toBeNull()
    expect(screen.queryByText(/email/i)).not.toBeInTheDocument()
  })
})

/* ——— Génération, mode API : données absentes, logo servi ——— */

class FakeEventSource implements EventSourceLike {
  static instances: FakeEventSource[] = []
  onopen: ((event: Event) => void) | null = null
  onmessage: ((event: MessageEvent<string>) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  readonly url: string
  constructor(url: string) {
    this.url = url
    FakeEventSource.instances.push(this)
  }
  close() {}
  push(events: readonly object[]) {
    for (const event of events) this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(event) }))
  }
}

const ARTIFACTS: Record<string, unknown> = {
  app_blueprint: fixtures.appBlueprint,
  asset_inventory: fixtures.assetInventory,
  brand_design: fixtures.brandDesign,
  content_package: fixtures.contentPackage,
  source_registry: fixtures.sourceRegistry,
}

/** Lance un run en mode API ; `served` : types d'artefacts que le backend simulé sait servir. */
async function startApiRun(served: readonly string[]) {
  FakeEventSource.instances = []
  vi.stubGlobal('EventSource', FakeEventSource)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/projects') return new Response(JSON.stringify({ project_id: 'prj_demo' }), { status: 201 })
      if (url === '/api/runs') return new Response(JSON.stringify({ run_id: 'run_demo1' }), { status: 201 })
      const kind = /\/artifacts\/([a-z_]+)\/v\d+$/.exec(url)?.[1]
      if (kind && served.includes(kind)) return new Response(JSON.stringify(ARTIFACTS[kind]), { status: 200 })
      return new Response('{}', { status: 404 })
    }),
  )
  renderApp('/generate', { source: 'api' })
  await screen.findByRole('heading', { level: 1 })
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Hôtel' } })
  fireEvent.click(screen.getByRole('button', { name: 'Generate my app' }))
  await waitFor(() => expect(FakeEventSource.instances.length).toBeGreaterThan(0))
  return FakeEventSource.instances.at(-1)!
}

const until = (type: WorkflowEvent['type']) => DEMO_RUN_SCENARIO.slice(0, DEMO_RUN_SCENARIO.findIndex((event) => event.type === type) + 1)

describe('génération en mode API', () => {
  beforeEach(() => {
    stubMedia()
    fastPacing()
  })
  afterEach(restorePacing)

  it('6 cartes de sources au plus (les plus récentes), jamais les rejetées', async () => {
    const stream = await startApiRun([])
    // jusqu'au début de la découverte des sources (étape Research)
    const start = DEMO_RUN_SCENARIO.slice(0, DEMO_RUN_SCENARIO.findIndex((event) => event.node === 'source_discovery') + 1)
    let seq = 100
    const discovered = (index: number, status = 'qualified') => ({
      ...DEMO_RUN_SCENARIO[0],
      seq: seq++,
      type: 'source_discovered',
      node: 'source_discovery',
      message: 'source',
      data: { source_id: `src_${index}`, url: `https://site${index}.example/`, domain: `site${index}.example`, source_type: 'press', status },
    })
    act(() => stream.push([...start, ...Array.from({ length: 8 }, (_, i) => discovered(i)), discovered(99, 'rejected')]))
    const domains = () => screen.queryAllByTestId('source-chip').map((chip) => chip.querySelector('.gb-scene-chip-domain')?.textContent)
    // 8 sources retenues : les 2 plus anciennes se sont effacées
    await waitFor(() => expect(domains()).toEqual(['site2', 'site3', 'site4', 'site5', 'site6', 'site7'].map((name) => `${name}.example`)))
    expect(screen.getAllByTestId('source-chip')[0]).toHaveTextContent('Press')
    expect(screen.queryByText('site99.example')).not.toBeInTheDocument()
  })

  it('artefacts non servis : ni pastilles, ni logo, ni phrase, ni relais ; aucune erreur, le nom reste en texte', async () => {
    const stream = await startApiRun([])
    act(() => stream.push(until('review_required')))
    expect(await screen.findByRole('region', { name: 'Your app is ready for review' })).toBeInTheDocument()
    expect(screen.queryAllByTestId('swatch')).toHaveLength(0)
    expect(screen.queryByTestId('font-name')).not.toBeInTheDocument()
    expect(screen.queryByTestId('assembly-logo')).not.toBeInTheDocument()
    expect(screen.queryByTestId('big-headline')).not.toBeInTheDocument()
    expect(screen.queryByTestId('real-phone')).not.toBeInTheDocument()
    expect(screen.getByTestId('assembly-name')).toHaveTextContent('Hôtel')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('logo servi : posé dans le header (texte alternatif de l’inventaire), gardé par le BlueprintPhone au relais ; échec de chargement : nom seul', async () => {
    const stream = await startApiRun(Object.keys(ARTIFACTS))
    act(() => stream.push(until('review_required')))
    await screen.findByRole('region', { name: 'Your app is ready for review' })
    const logo = await screen.findByTestId('assembly-logo')
    expect(logo).toHaveAttribute('src', '/api/projects/prj_demo/assets/asset_logo')
    expect(logo).toHaveAttribute('alt', 'Les Jardins du Golfe')
    // même header après le relais : le BlueprintPhone (audience client) montre le même logo
    const realLogo = within(screen.getByTestId('real-phone')).getByTestId('app-logo')
    expect(realLogo).toHaveAttribute('src', '/api/projects/prj_demo/assets/asset_logo')
    fireEvent.error(logo)
    expect(screen.queryByTestId('assembly-logo')).not.toBeInTheDocument()
    expect(screen.getByTestId('assembly-name')).toHaveTextContent(blueprint.app_identity.name)
  })
})

describe('captures du carrousel', () => {
  it('même liste et même ordre que les modèles de la page /', async () => {
    const { SHOWCASE_IDS } = await import('../features/create/showcase')
    const { APP_TEMPLATES } = await import('../features/create/templates')
    expect([...SHOWCASE_IDS]).toEqual(APP_TEMPLATES.map((template) => template.id))
  })
})
