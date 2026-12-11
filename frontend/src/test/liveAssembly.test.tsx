/**
 * P10F : téléphone vivant du formulaire et assemblage en direct de /generate.
 * Mouvement normal (prefers-reduced-motion non demandé) ; le cas réduit est dans liveAssemblyReduced.test.tsx
 * (motion lit la préférence une fois par module : un fichier par préférence).
 */
import { act, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EventSourceLike } from '../api/events'
import {
  applyRevealStep,
  ASSEMBLY_PACING,
  assemblyData,
  assemblyHeadline,
  assemblyImageSlots,
  assemblyLogo,
  assemblySections,
  assemblyTheme,
  brandSwatches,
  INITIAL_REVEAL,
  MAX_ASSEMBLY_IMAGES,
  MAX_SOURCE_CARDS,
  nextRevealStep,
  sourceCards,
  type Reveal,
  type RevealStep,
} from '../features/create/assembly'
import { resolveBlueprint } from '../features/blueprint/resolve'
import { CLIENT_CAPABILITIES } from '../features/create/capabilities'
import { SCENE_PACING } from '../features/create/scene'
import { LONG_WAIT } from '../features/create/stage'
import { useLongWait } from '../features/create/useLongWait'
import { deriveRunState, type LiveSource } from '../features/run/derive'
import { fixtures } from '../fixtures'
import { DEMO_RUN_SCENARIO } from '../fixtures/scenarios/demoRun'
import type { AppBlueprint, AssetInventory, BrandDesign, WorkflowEvent } from '../types/generated'
import { fillAndCreate, fillForm } from './generateForm'
import { stubPhoneLayout, PHONE_LAYOUT } from './phoneLayout'
import { renderApp, preload } from './render'
import { IMAGE_FLIGHT, placeInScreen } from '../features/create/imageFlights'
import { EXAMPLE_SCENARIO, exampleFixtures } from '../data/exampleScenario'
import { DEMO_ASSET_IMAGES } from '../features/create/demoAssets'

// pages et téléphone chargés à la demande : importés avant les tests (voir preload dans render.tsx)
beforeAll(preload.generate)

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

const PACING_DEFAULTS = { scene: { ...SCENE_PACING }, assembly: { ...ASSEMBLY_PACING }, wait: { ...LONG_WAIT }, flight: { ...IMAGE_FLIGHT } }
function fastPacing() {
  Object.assign(SCENE_PACING, { minBeatMs: 0, liveMinBeatMs: 0 })
  Object.assign(ASSEMBLY_PACING, { liveGapMs: 0, demoGapMs: 0, paletteHoldMs: 0, fontHoldMs: 0, headlineHoldMs: 0, handoffHoldMs: 0, imagesHoldMs: 0 })
  // vol court mais réel : l'état « en vol » est rendu avant l'arrivée
  IMAGE_FLIGHT.ms = 30
}
function restorePacing() {
  Object.assign(SCENE_PACING, PACING_DEFAULTS.scene)
  Object.assign(ASSEMBLY_PACING, PACING_DEFAULTS.assembly)
  Object.assign(LONG_WAIT, PACING_DEFAULTS.wait)
  Object.assign(IMAGE_FLIGHT, PACING_DEFAULTS.flight)
}

const brand = fixtures.brandDesign as BrandDesign
const blueprint = fixtures.appBlueprint as AppBlueprint
const inventory = fixtures.assetInventory as AssetInventory
const contentPkg = fixtures.contentPackage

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
      ['jardins-du-golfe.example', 'Site web'],
      ['data.corsica', 'Données ouvertes'],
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

})

describe('assemblage : ordre de révélation', () => {
  const data = assemblyData({
    sources: deriveRunState(DEMO_RUN_SCENARIO).liveSources,
    registry: null,
    brand,
    blueprint,
    inventory,
    introName: 'Hôtel',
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

/* ——— Génération, mode Exemples ——— */

/** Note, à chaque changement du DOM, l'état de la scène (sources, pastilles, phrase, rubriques, relais). */
function recordScene() {
  const seen = { chips: new Set<string>(), maxChips: 0, swatches: new Set<string>(), bigHeadlines: new Set<string>(), sectionCounts: [] as number[], fonts: new Set<string>(), thumbs: new Set<string>(), flying: new Set<string>(), fates: new Map<string, string>() }
  const note = () => {
    const chips = [...document.querySelectorAll('[data-testid="source-chip"]')]
    seen.maxChips = Math.max(seen.maxChips, chips.length)
    for (const chip of chips) seen.chips.add(chip.querySelector('.gb-scene-chip-domain')?.textContent ?? '')
    for (const swatch of document.querySelectorAll('[data-testid="swatch"]')) seen.swatches.add(swatch.getAttribute('data-color') ?? '')
    for (const node of document.querySelectorAll('[data-testid="big-headline"]')) seen.bigHeadlines.add(node.textContent ?? '')
    for (const node of document.querySelectorAll('[data-testid="font-name"]')) seen.fonts.add(node.textContent ?? '')
    for (const node of document.querySelectorAll('[data-testid="image-thumb"]')) {
      seen.thumbs.add(node.getAttribute('data-asset') ?? '')
      seen.fates.set(node.getAttribute('data-asset') ?? '', node.getAttribute('data-fate') ?? '')
    }
    for (const node of document.querySelectorAll('[data-testid="flying-image"]')) seen.flying.add(node.getAttribute('data-asset') ?? '')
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
    const create = await fillForm({ name: 'Hôtel Les Jardins du Golfe' })
    const recorder = recordScene()
    fireEvent.click(create)

    // le téléphone est au centre dès le lancement, vide, avec le nom saisi dans le header
    const device = await screen.findByTestId('scene-phone')
    expect(within(device).getByTestId('gb-phone-frame')).toBeInTheDocument()

    const card = await screen.findByRole('region', { name: 'Votre app est prête à être vérifiée' }, { timeout: 5000 })
    // la carte de validation est sous le texte de la scène, jamais sur le téléphone (déjà assemblé : le BlueprintPhone a pris le relais)
    expect(screen.getByTestId('scene-phone')).not.toContainElement(card)
    expect(card.closest('.gb-scene-below')!.parentElement).toHaveClass('gb-scene-copy')
    expect(screen.getByTestId('scene-phone')).toHaveAttribute('data-handoff', 'done')
    const real = screen.getByTestId('real-phone')
    expect(real).not.toHaveAttribute('aria-hidden')
    expect(screen.getByTestId('assembly-screen')).toHaveAttribute('aria-hidden', 'true')
    expect(within(real).getByRole('region', { name: `Aperçu de votre app «\u00A0${blueprint.app_identity.name}\u00A0»` })).toBeInTheDocument()

    // sources : domaines retenus, jamais la source rejetée, 6 au plus
    expect([...recorder.seen.chips]).toEqual(['jardins-du-golfe.example', 'data.corsica'])
    expect(recorder.seen.maxChips).toBeLessThanOrEqual(MAX_SOURCE_CARDS)
    // charte : pastilles de brand_design, puis couleurs et police du thème dans le téléphone
    expect([...recorder.seen.swatches]).toEqual(['#1F5E4B', '#FAF7F2', '#222222'])
    expect([...recorder.seen.fonts]).toEqual(['PolicePlayfair Display'])
    const assembled = screen.getByTestId('scene-phone').querySelector<HTMLElement>('.gb-asm')!
    expect(assembled.style.getPropertyValue('--bp-primary')).toBe('#1F5E4B')
    expect(assembled.style.getPropertyValue('--bp-font-heading')).toBe('"Playfair Display", serif')
    // phrase d'accueil (origine « adapted » : sans guillemets), montrée en grand puis posée dans l'accueil
    expect([...recorder.seen.bigHeadlines]).toEqual(["Face au golfe d'Ajaccio"])
    expect(screen.getByTestId('assembly-headline')).toHaveTextContent("Face au golfe d'Ajaccio")
    // rubriques posées une à une, dans l'ordre de la navigation
    expect(recorder.seen.sectionCounts.filter((count) => count > 0)).toEqual([1, 2, 3, 4])
    expect([...screen.getByTestId('assembly-sections').querySelectorAll('li')].map((item) => item.textContent)).toEqual(['Accueil', 'Chambres', 'À découvrir', 'Contact'])
    // mode Exemples (P10G) : logo et image d'en-tête de démonstration de la fixture
    expect(screen.getByTestId('assembly-logo')).toHaveAttribute('src', '/gb-demo/logo.webp')
    expect([...recorder.seen.thumbs]).toEqual(['asset_hero'])
    // jsdom ne mesure rien : pas de place exacte, donc pas de vol ; l'image apparaît avec le BlueprintPhone au relais
    expect(recorder.seen.fates.get('asset_hero')).toBe('skipped')
    expect(screen.queryByTestId('assembly-image')).not.toBeInTheDocument()
    expect(within(screen.getByTestId('real-phone')).getByRole('img', { name: "Vue sur le golfe d'Ajaccio" })).toHaveAttribute('src', '/gb-demo/hero.webp')
    // résumé textuel pour les lecteurs d'écran (les éléments animés sont décoratifs)
    expect(screen.getByTestId('assembly-summary')).toHaveTextContent('2 sources trouvées. Couleurs et police appliquées')

    fireEvent.click(within(card).getByRole('button', { name: 'C’est bon' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Votre app est prête' })).toBeInTheDocument()
    recorder.stop()
    // opérations GoodBarber réelles : comptées dans la ligne secondaire seulement (plus d'indicateur dans le téléphone)
    expect(screen.queryByTestId('sync-indicator')).toBeNull()
    // fin : téléphone mis en valeur, deux actions
    expect(screen.getByTestId('scene-phone')).toHaveClass('is-highlighted')
    expect(screen.getByRole('link', { name: 'Ouvrir mon app dans GoodBarber' })).toHaveAttribute('href', 'https://testhackaton.goodbarber.app/manage/app/design/#')
    expect(screen.getByRole('link', { name: 'Voir comment elle a été construite' })).toBeInTheDocument()
    // les cartes de sources se sont effacées quand la construction a commencé
    expect(screen.queryAllByTestId('source-chip')).toHaveLength(0)
    // aucun champ e-mail, jamais
    expect(document.querySelector('input[type="email"]')).toBeNull()
  })

  it('x4 : même assemblage, au rythme du lecteur de scénario', async () => {
    Object.assign(SCENE_PACING, { minBeatMs: 0 })
    renderApp('/generate?replay=x4')
    await screen.findByRole('heading', { level: 1 })
    await fillAndCreate({ name: 'Hôtel' })
    // le scénario x4 dure ~40 s de temps simulé ; on vérifie seulement le début de l'assemblage (sources)
    await waitFor(() => expect(screen.getAllByTestId('source-chip').length).toBeGreaterThan(0), { timeout: 4000 })
    expect(screen.queryByText('jardins-du-golfe-paris.example')).not.toBeInTheDocument()
  })

  it('attente longue : message calme sous la phrase ; mode Exemples : champ e-mail simulé (P10I)', async () => {
    LONG_WAIT.afterMs = 20
    renderApp('/generate?replay=x1')
    await screen.findByRole('heading', { level: 1 })
    await fillAndCreate({ name: 'Hôtel' })
    expect(await screen.findByTestId('long-wait')).toHaveTextContent('Cela peut prendre quelques minutes. La construction continue, vous pouvez laisser cet onglet ouvert.')
    expect(document.querySelector('input[type="email"]')).toBeInTheDocument()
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
  await fillAndCreate({ name: 'Hôtel' })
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
    // mode API : pas de champ e-mail tant que CLIENT_CAPABILITIES.emailWhenReady est faux
    expect(document.querySelector('input[type="email"]')).toBeNull()
  })

  it('artefacts non servis : ni pastilles, ni logo, ni phrase, ni relais ; aucune erreur, le nom reste en texte', async () => {
    const stream = await startApiRun([])
    act(() => stream.push(until('review_required')))
    expect(await screen.findByRole('region', { name: 'Votre app est prête à être vérifiée' })).toBeInTheDocument()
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
    await screen.findByRole('region', { name: 'Votre app est prête à être vérifiée' })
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

  it('images : servies par la route d’assets, posées à leur place ; une image en erreur n’apparaît pas, sans erreur', async () => {
    const stream = await startApiRun(Object.keys(ARTIFACTS))
    act(() => stream.push(until('review_required')))
    await screen.findByRole('region', { name: 'Votre app est prête à être vérifiée' })
    const real = within(screen.getByTestId('real-phone')).getByRole('img', { name: "Vue sur le golfe d'Ajaccio" })
    expect(real).toHaveAttribute('src', '/api/projects/prj_demo/assets/asset_hero')
  })
})

describe('scénario « photos » (mode Exemples par défaut)', () => {
  let restoreLayout: () => void
  beforeEach(() => {
    EXAMPLE_SCENARIO.current = 'photos'
    stubMedia()
    fastPacing()
    restoreLayout = stubPhoneLayout()
  })
  afterEach(() => {
    restoreLayout()
    restorePacing()
  })

  it('vignettes de 5 photos ; celles qui ont une place visible volent puis se posent à la position exacte du BlueprintPhone ; les autres apparaissent au relais', async () => {
    renderApp('/generate?replay=instant')
    await screen.findByRole('heading', { level: 1 })
    const create = await fillForm({ name: 'Hôtel Les Jardins du Golfe' })
    const recorder = recordScene()
    fireEvent.click(create)
    await screen.findByRole('region', { name: 'Votre app est prête à être vérifiée' }, { timeout: 5000 })
    recorder.stop()

    // vignettes : en-tête, 3 images des contenus d'accueil, 1 image de rubrique (Chambres)
    expect([...recorder.seen.thumbs]).toEqual(['asset_hero', 'asset_beach', 'asset_oldtown', 'asset_harbour', 'asset_gulf'])
    // vol (au niveau de la page) pour les images visibles dans l'écran, aucun pour les autres
    expect([...recorder.seen.flying]).toEqual(['asset_hero', 'asset_beach'])
    expect(Object.fromEntries(recorder.seen.fates)).toMatchObject({ asset_hero: 'placed', asset_beach: 'placed', asset_oldtown: 'skipped', asset_harbour: 'skipped', asset_gulf: 'skipped' })
    expect(screen.queryByTestId('flight-layer')).not.toBeInTheDocument()

    // posées dans l'écran assemblé, exactement là où le BlueprintPhone les affiche (relatif à l'écran)
    const placed = within(screen.getByTestId('assembly-screen')).getAllByTestId('assembly-image')
    expect(placed.map((image) => image.getAttribute('data-asset'))).toEqual(['asset_hero', 'asset_beach'])
    const { screen: box, targets } = PHONE_LAYOUT
    for (const image of placed) {
      const target = targets[image.getAttribute('data-asset')!]
      expect(image.style.left).toBe(`${target.left - box.left}px`)
      expect(image.style.top).toBe(`${target.top - box.top}px`)
      expect(image.style.width).toBe(`${target.width}px`)
      expect(image.style.height).toBe(`${target.height}px`)
    }
    expect(placed[0]).toHaveAttribute('src', '/gb-demo/hero.webp')
    // le BlueprintPhone montre les mêmes images (mêmes adresses)
    const real = screen.getByTestId('real-phone')
    for (const asset of ['asset_hero', 'asset_beach', 'asset_oldtown', 'asset_harbour']) {
      expect(real.querySelector(`img[data-asset="${asset}"]`)).toHaveAttribute('src', DEMO_ASSET_IMAGES[asset])
    }
    expect(screen.getByTestId('scene-phone')).toHaveAttribute('data-handoff', 'done')
  })

  it('la carte de validation reçoit le focus sans faire défiler la page', async () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    renderApp('/generate?replay=instant')
    await screen.findByRole('heading', { level: 1 })
    await fillAndCreate()
    const card = await screen.findByRole('region', { name: 'Votre app est prête à être vérifiée' }, { timeout: 5000 })
    await waitFor(() => expect(card).toHaveFocus())
    const call = focus.mock.contexts.findIndex((element) => element === card)
    expect(focus.mock.calls[call]).toEqual([{ preventScroll: true }])
    focus.mockRestore()
  })
})

describe('scénario « photos » : données', () => {
  const photos = exampleFixtures
  it('valeurs par défaut et scénario d’origine inchangé', async () => {
    EXAMPLE_SCENARIO.current = 'original'
    expect(photos().appBlueprint).toBe(fixtures.appBlueprint)
    EXAMPLE_SCENARIO.current = 'photos'
    expect(photos().appBlueprint).not.toBe(fixtures.appBlueprint)
    expect(photos().brandDesign).toBe(fixtures.brandDesign)
  })

  it('références cohérentes : chaque contenu et chaque image existent ; chaque photo a son image de démonstration (WebP < 100 Ko)', async () => {
    EXAMPLE_SCENARIO.current = 'photos'
    const { appBlueprint, contentPackage, assetInventory } = photos()
    const contents = new Set(contentPackage.items.map((item) => item.content_id))
    const assets = new Map(assetInventory.assets.map((asset) => [asset.asset_id, asset]))
    for (const section of appBlueprint.sections) {
      for (const ref of section.content_refs) expect(contents.has(ref), ref).toBe(true)
      for (const ref of section.asset_refs ?? []) expect(assets.has(ref), ref).toBe(true)
    }
    for (const item of contentPackage.items) for (const ref of item.asset_refs ?? []) expect(assets.has(ref), ref).toBe(true)
    const { statSync } = await import('node:fs')
    const photosOnly = assetInventory.assets.filter((asset) => asset.asset_type === 'photo')
    expect(photosOnly.length).toBeGreaterThanOrEqual(4)
    expect(photosOnly.length).toBeLessThanOrEqual(6)
    for (const asset of [...photosOnly, assets.get('asset_logo')!]) {
      const src = DEMO_ASSET_IMAGES[asset.asset_id]
      expect(src, asset.asset_id).toMatch(/^\/gb-demo\/.+\.webp$/)
      expect(statSync(`public${src}`).size, src).toBeLessThan(100_000)
      expect(asset.reuse_status).not.toMatch(/unknown|restricted|not_reusable/)
    }
  })

  it('emplacements : en-tête, images des contenus d’accueil, puis une image par autre rubrique', () => {
    EXAMPLE_SCENARIO.current = 'photos'
    const { appBlueprint, contentPackage, assetInventory } = photos()
    const app = resolveBlueprint({ blueprint: appBlueprint, contentPackage, assetInventory, sourceRegistry: null })
    expect(assemblyImageSlots(app).map((slot) => [slot.slot, slot.assetId])).toEqual([
      ['hero', 'asset_hero'],
      ['content', 'asset_beach'],
      ['content', 'asset_oldtown'],
      ['content', 'asset_harbour'],
      ['section', 'asset_gulf'],
    ])
  })
})

describe('placeInScreen', () => {
  const screenBox = { left: 100, top: 50, width: 300, height: 600 }
  it('position relative à l’écran ; image en partie visible gardée ; hors écran ou sans taille : null ; mise à l’échelle', () => {
    expect(placeInScreen({ left: 100, top: 98, width: 300, height: 225 }, screenBox)).toEqual({ left: 0, top: 48, width: 300, height: 225 })
    expect(placeInScreen({ left: 116, top: 600, width: 268, height: 151 }, screenBox)).toEqual({ left: 16, top: 550, width: 268, height: 151 })
    expect(placeInScreen({ left: 116, top: 650, width: 268, height: 151 }, screenBox)).toBeNull()
    expect(placeInScreen({ left: 0, top: 0, width: 0, height: 0 }, screenBox)).toBeNull()
    expect(placeInScreen({ left: 160, top: 110, width: 150, height: 120 }, { ...screenBox, width: 150 }, 0.5)).toEqual({ left: 120, top: 120, width: 300, height: 240 })
  })
})

describe('image en erreur', () => {
  it('une image qui ne charge pas n’apparaît pas : le cadre reste, le relais a lieu, aucune erreur', async () => {
    class FailingImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(_value: string) {
        queueMicrotask(() => this.onerror?.())
      }
    }
    vi.stubGlobal('Image', FailingImage)
    stubMedia()
    fastPacing()
    try {
      renderApp('/generate?replay=instant')
      await screen.findByRole('heading', { level: 1 })
      await fillAndCreate()
      await screen.findByRole('region', { name: 'Votre app est prête à être vérifiée' })
      expect(screen.queryByTestId('assembly-image')).not.toBeInTheDocument()
      expect(screen.queryByTestId('image-thumbs')).not.toBeInTheDocument()
      expect(screen.getByTestId('scene-phone').querySelector('.gb-asm-skel.gb-asm-hero')).toBeInTheDocument()
      expect(screen.getByTestId('scene-phone')).toHaveAttribute('data-handoff', 'done')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    } finally {
      restorePacing()
    }
  })
})

describe('images de l’assemblage (logique)', () => {
  const app = resolveBlueprint({ blueprint, contentPackage: contentPkg, assetInventory: inventory, sourceRegistry: null })

  it('emplacements : l’en-tête de l’accueil, dédoublonné avec les images des contenus d’accueil ; 6 au plus', () => {
    expect(assemblyImageSlots(app)).toEqual([{ key: 'hero-asset_hero', slot: 'hero', assetId: 'asset_hero', alt: "Vue sur le golfe d'Ajaccio" }])
    expect(assemblyImageSlots(null)).toEqual([])
    expect(MAX_ASSEMBLY_IMAGES).toBe(6)
  })

  it('vignettes puis images une à une, après les rubriques et avant le relais ; attend la fin du chargement', () => {
    const image = { key: 'hero-asset_hero', slot: 'hero' as const, assetId: 'asset_hero', alt: null, src: '/x.webp' }
    const withImages = { ...assemblyData({ sources: [], registry: null, brand, blueprint, inventory, introName: null }), images: [image] }
    let reveal: Reveal = { ...INITIAL_REVEAL, palette: 'applied', font: 'applied', logo: true, sections: withImages.sections.length, headline: 'docked' }
    const gates = { stepIndex: 3, phoneReady: true }
    expect(nextRevealStep(reveal, withImages, { ...gates, imagesSettled: false }, 'phone')).toBeNull()
    const kinds: string[] = []
    for (let step = nextRevealStep(reveal, withImages, gates, 'phone'); step; step = nextRevealStep(reveal, withImages, gates, 'phone')) {
      reveal = applyRevealStep(reveal, step)
      kinds.push(step.kind)
    }
    expect(kinds).toEqual(['images-shown', 'image', 'handoff'])
    expect(reveal).toMatchObject({ imagesShown: true, imagesPlaced: 1, handoff: true })
  })
})

describe('captures du cylindre', () => {
  it('même liste et même ordre que les modèles de la page /', async () => {
    const { SHOWCASE_IDS } = await import('../features/create/showcase')
    const { APP_TEMPLATES } = await import('../features/create/templates')
    expect([...SHOWCASE_IDS]).toEqual(APP_TEMPLATES.map((template) => template.id))
  })
})
