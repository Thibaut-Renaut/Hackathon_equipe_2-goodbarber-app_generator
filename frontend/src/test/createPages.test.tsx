import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EventSourceLike } from '../api/events'
import { ASSEMBLY_PACING } from '../features/create/assembly'
import { SCENE_PACING } from '../features/create/scene'
import { GOODBARBER_CREATE_URL } from '../features/create/templates'
import { scoresFromReport } from '../api/scores'
import { fixtures } from '../fixtures'
import { DEMO_RUN_SCENARIO } from '../fixtures/scenarios/demoRun'
import { DESCRIPTION, fillAndCreate, fillForm, stepTitle } from './generateForm'
import { renderApp, preload } from './render'
import { formatNumber } from '../features/create/copy'

// pages et téléphone chargés à la demande : importés avant les tests (voir preload dans render.tsx)
beforeAll(() => Promise.all([preload.create(), preload.generate()]))

/** Rythmes d'affichage à zéro (P10E : file des phrases ; P10F : mode API et assemblage), puis valeurs d'origine. */
const PACING_DEFAULTS = { scene: { ...SCENE_PACING }, assembly: { ...ASSEMBLY_PACING } }
function fastPacing() {
  Object.assign(SCENE_PACING, { minBeatMs: 0, liveMinBeatMs: 0 })
  Object.assign(ASSEMBLY_PACING, { liveGapMs: 0, demoGapMs: 0, paletteHoldMs: 0, fontHoldMs: 0, headlineHoldMs: 0, handoffHoldMs: 0, imagesHoldMs: 0 })
}
function restorePacing() {
  Object.assign(SCENE_PACING, PACING_DEFAULTS.scene)
  Object.assign(ASSEMBLY_PACING, PACING_DEFAULTS.assembly)
}

const cards = () => within(screen.getByRole('list', { name: 'Types d’app' })).getAllByRole('button')

describe('page 1 : clone de la page « Create » (/)', () => {
  it('affiche la page de référence, sans la navigation du Studio', async () => {
    renderApp('/?order=fixed')
    expect(await screen.findByRole('heading', { level: 1, name: 'Quelle app voulez-vous créer ?' })).toBeInTheDocument()
    expect(screen.getByText(/Choisissez ce qui s'en rapproche le plus/)).toBeInTheDocument()
    const steps = within(screen.getByRole('list', { name: 'Étapes' })).getAllByRole('listitem')
    expect(steps.map((step) => step.textContent)).toEqual(['1App', '2Style', '3Navigation', '4Nom', '5Compte'])
    expect(steps[0]).toHaveAttribute('aria-current', 'step')
    expect(screen.getByRole('img', { name: 'Android' })).toBeInTheDocument()
    expect(cards()).toHaveLength(19)
    expect(cards()[0]).toHaveTextContent('Évènements')
    expect(screen.getByTestId('phone-placeholder')).toHaveTextContent("Choisissez un type d'app pour commencer")
    expect(screen.queryByRole('link', { name: /Suivant/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Navigation principale' })).not.toBeInTheDocument()
    expect(screen.queryByRole('note', { name: "Données d'exemple" })).not.toBeInTheDocument()
    // aucune ressource chargée depuis un autre domaine
    for (const img of document.querySelectorAll('img')) expect(img.getAttribute('src')).toMatch(/^\/gb-create\//)
  })

  it('filtres fonctionnels : Contenu (14), eCommerce (5), Tous (19)', async () => {
    renderApp('/?order=fixed')
    await screen.findByRole('heading', { level: 1 })
    const filters = within(screen.getByRole('group', { name: 'Filtrer les types d’app' }))
    expect(filters.getByRole('button', { name: 'Tous' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(filters.getByRole('button', { name: 'Contenu' }))
    expect(cards()).toHaveLength(14)
    expect(filters.getByRole('button', { name: 'Contenu' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(filters.getByRole('button', { name: 'eCommerce' }))
    expect(cards().map((card) => card.querySelector('.gb-card-label')?.textContent)).toEqual([
      'Épicerie',
      'eCommerce',
      'Restaurant',
      'Commerce Local',
      'Autre eCommerce',
    ])
    fireEvent.click(filters.getByRole('button', { name: 'Tous' }))
    expect(cards()).toHaveLength(19)
  })

  it('sélection d’une carte : bordure, téléphone mis à jour, « Suivant » vers la vraie page GoodBarber', async () => {
    renderApp('/?order=fixed')
    await screen.findByRole('heading', { level: 1 })
    const tourism = cards().find((card) => card.textContent?.startsWith('Guide touristique'))!
    expect(tourism).toHaveAccessibleDescription('Fournissez des informations sur les attractions locales, les événements et les restaurants.')
    fireEvent.click(tourism)
    expect(tourism).toHaveAttribute('aria-pressed', 'true')
    expect(tourism).toHaveClass('is-selected')
    expect(screen.getByTestId('template-preview')).toHaveAttribute('src', '/gb-create/previews/165.webp')
    expect(screen.queryByTestId('phone-placeholder')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Suivant' })).toHaveAttribute('href', GOODBARBER_CREATE_URL)
  })

  it('ordre aléatoire par défaut (comme la référence), mêmes 19 cartes', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0)
    renderApp('/')
    await screen.findByRole('heading', { level: 1 })
    expect(cards()).toHaveLength(19)
    expect(cards()[0]).not.toHaveTextContent('Évènements')
    random.mockRestore()
  })

  it('?order=<ids> place ces modèles en tête, les autres gardent leur ordre', async () => {
    renderApp('/?order=200,167')
    await screen.findByRole('heading', { level: 1 })
    expect(cards()).toHaveLength(19)
    expect(cards()[0]).toHaveTextContent('Restaurant')
    expect(cards()[1]).toHaveTextContent('École')
    expect(cards()[2]).toHaveTextContent('Évènements')
  })

  it('le bouton ajouté mène à /generate', async () => {
    const { router } = renderApp('/?order=fixed')
    const link = await screen.findByRole('link', { name: 'Déjà en ligne ? Générez votre app automatiquement' })
    fireEvent.click(link)
    expect(await screen.findByRole('heading', { level: 1, name: 'Comment s’appelle votre app\u202F?' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/generate')
  })
})

describe('scène de génération, mode Exemples', () => {
  beforeEach(fastPacing)
  afterEach(restorePacing)

  /** Suit les beats montrés par la scène (attribut data-beat), dès son montage. */
  function recordBeats() {
    const beats: string[] = []
    const note = () => {
      const beat = document.querySelector('[data-beat]')?.getAttribute('data-beat')
      if (beat && beats.at(-1) !== beat) beats.push(beat)
    }
    const observer = new MutationObserver(note)
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-beat'] })
    return { beats, stop: () => observer.disconnect() }
  }

  it('parcours complet : 5 étapes dans l’ordre, validation (focus), app prête, lien vers le Studio', async () => {
    const { router } = renderApp('/generate?replay=instant')
    await screen.findByRole('heading', { level: 1 })
    const create = await fillForm({ name: 'Hôtel Les Jardins du Golfe', website: 'jardins-du-golfe.example' })
    const recorder = recordBeats()
    fireEvent.click(create)

    // le rejeu s'arrête sur la validation humaine : la carte apparaît et prend le focus
    const card = await screen.findByRole('region', { name: 'Votre app est prête à être vérifiée' }, { timeout: 5000 })
    expect(screen.queryByTestId('scores-panel')).not.toBeInTheDocument()
    await waitFor(() => expect(card).toHaveFocus())
    expect(screen.getByRole('heading', { level: 1, name: 'Découvrez votre app' })).toBeInTheDocument()
    expect(screen.getByTestId('scene-step')).toHaveTextContent('Étape 4 sur 5 : Construction')
    expect(screen.queryByRole('button', { name: 'Créer mon app' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('cylinder')).not.toBeInTheDocument()
    // plus de liste d'étapes ni de barre de progression
    expect(screen.queryByRole('list', { name: 'Étapes' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('progress-research')).not.toBeInTheDocument()
    // P10J : plus de fond aurore (fond neutre)
    expect(screen.queryByTestId('aurora')).not.toBeInTheDocument()
    // aucun badge « Données de démo » (retiré à la demande de Fabien)
    expect(screen.queryByText('Données de démo')).not.toBeInTheDocument()
    // téléphone : l'app conçue, sans badges d'origine ni outils du Studio
    const phone = await screen.findByRole('region', { name: `Aperçu de votre app «\u00A0${fixtures.appBlueprint.app_identity.name}\u00A0»` })
    expect(screen.queryByRole('switch', { name: 'Afficher les origines' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('font-note')).not.toBeInTheDocument()
    expect(within(phone).queryByTestId('generated-notice')).not.toBeInTheDocument()
    expect(phone).not.toHaveTextContent(/mode Exemples|manquant|asset_|sec_|https?:\/\//)

    fireEvent.click(within(card).getByRole('button', { name: 'C’est bon' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Votre app est prête' })).toBeInTheDocument()
    recorder.stop()
    // file d'attente : chaque étape est montrée, dans l'ordre, même en rejeu instantané
    expect(recorder.beats).toEqual(['info', 'research', 'design', 'review', 'building', 'ready'])
    expect(screen.getByTestId('scene-step')).toHaveTextContent('Étape 5 sur 5 : Prête')
    expect(screen.queryByRole('region', { name: 'Votre app est prête à être vérifiée' })).not.toBeInTheDocument()
    // exemple : le bouton ouvre l'app GoodBarber de test (GOODBARBER_APP_URL), dans un nouvel onglet
    const open = screen.getByRole('link', { name: 'Ouvrir mon app dans GoodBarber' })
    expect(open).toHaveAttribute('href', 'https://testhackaton.goodbarber.app/manage/app/design/#')
    expect(open).toHaveAttribute('target', '_blank')
    // Récapitulatif sous le bouton GoodBarber, sous-scores repliés.
    const scores = await screen.findByRole('region', { name: 'Score de préparation' })
    // le score arrive d'une requête (fixture résolue au tour suivant) : on attend la valeur, la région s'affiche avant
    await waitFor(() => expect(screen.getByTestId('readiness-score')).toHaveTextContent(`${formatNumber(fixtures.qaReport.readiness_score!)}/100`))
    expect(within(scores).getAllByTestId('axis-score').map((row) => row.getAttribute('data-axis'))).toEqual([
      'visual_identity',
      'section_structure',
      'content_quality',
      'information_reliability',
      'navigation',
    ])
    expect(within(scores).getByText('Identité visuelle')).toBeInTheDocument()
    expect(open.compareDocumentPosition(scores) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(document.querySelector('.gb-scene-stage')).toHaveClass('has-scores')

    fireEvent.click(screen.getByRole('link', { name: 'Voir comment elle a été construite' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Studio' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/studio')
    expect(await screen.findAllByText('génération terminée')).not.toHaveLength(0)
  })

  it('les lignes secondaires ne reprennent que les chiffres des événements ; la phrase principale est annoncée', async () => {
    renderApp('/generate?replay=instant')
    await screen.findByRole('heading', { level: 1 })
    const create = await fillForm()
    const secondaries: string[] = []
    const observer = new MutationObserver(() => {
      for (const node of document.querySelectorAll('[data-testid="scene-secondary"]')) {
        const text = node.textContent ?? ''
        if (text && !secondaries.includes(text)) secondaries.push(text)
      }
    })
    observer.observe(document.body, { subtree: true, childList: true, characterData: true })
    fireEvent.click(create)
    fireEvent.click(await screen.findByRole('button', { name: 'C’est bon' }))
    await waitFor(() => expect(document.querySelector('[data-beat]')).toHaveAttribute('data-beat', 'ready'))
    observer.disconnect()
    expect(secondaries).toContain('Nous lisons vos réponses')
    expect(secondaries).toContain('Nous avons fait 2 modifications dans GoodBarber')
    expect(secondaries.at(-1)).toBe('Ceci est un exemple\u00A0: aucune app réelle n’a été créée')
    // l'ancienne phrase quitte le DOM à l'image suivante (AnimatePresence) : on attend qu'il n'en reste qu'une
    await waitFor(() => expect(screen.getAllByTestId('scene-headline')).toHaveLength(1))
    expect(screen.getByTestId('scene-headline').closest('[aria-live="polite"]')).not.toBeNull()
  })
})

/** EventSource simulé (jsdom n'en a pas) : le test pousse les trames. */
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

describe('génération en direct, mode API (routes provisoires)', () => {
  beforeEach(fastPacing)
  afterEach(restorePacing)

  it('crée le projet, lance le run, suit le flux et valide par /approve', async () => {
    FakeEventSource.instances = []
    vi.stubGlobal('EventSource', FakeEventSource)
    const calls: { url: string; method: string; body: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(init.body as string) : null })
        if (url === '/api/projects') return new Response(JSON.stringify({ project_id: 'prj_demo' }), { status: 201 })
        if (url === '/api/runs') return new Response(JSON.stringify({ run_id: 'run_demo1' }), { status: 201 })
        if (url.endsWith('/approve')) return new Response(null, { status: 204 })
        if (url === '/api/runs/run_demo1/scores')
          return new Response(JSON.stringify(scoresFromReport(fixtures.qaReport, 'run_demo1', 'prj_demo', 'qa_report:v1')), { status: 200 })
        return new Response('{}', { status: 404 })
      }),
    )
    const { router } = renderApp('/generate', { source: 'api' })
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByText('Données de démo')).not.toBeInTheDocument()
    await fillAndCreate({ website: 'jardins-du-golfe.example', links: ['https://facebook.example/hotel'] })

    await waitFor(() => expect(router.state.location.search).toBe('?project=prj_demo&run=run_demo1'))
    expect(calls[0]).toEqual({
      url: '/api/projects',
      method: 'POST',
      body: {
        schema_version: '2.0.0',
        entity_name: 'Hôtel',
        description: DESCRIPTION,
        urls: ['https://jardins-du-golfe.example/', 'https://facebook.example/hotel'],
        run_settings: { mode: 'live', autonomy: 'review_before_sync', limits_profile: 'demo' },
      },
    })
    expect(calls[1]).toEqual({ url: '/api/runs', method: 'POST', body: { project_id: 'prj_demo' } })

    await waitFor(() => expect(FakeEventSource.instances.length).toBeGreaterThan(0))
    const stream = FakeEventSource.instances.at(-1)!
    expect(stream.url).toBe('/api/runs/run_demo1/events')
    const reviewIndex = DEMO_RUN_SCENARIO.findIndex((event) => event.type === 'review_required')
    act(() => stream.push(DEMO_RUN_SCENARIO.slice(0, reviewIndex + 1)))
    fireEvent.click(await screen.findByRole('button', { name: 'C’est bon' }))
    await waitFor(() => expect(calls.some((call) => call.url === '/api/runs/run_demo1/approve')))
    expect(calls.find((call) => call.url.endsWith('/approve'))).toEqual({ url: '/api/runs/run_demo1/approve', method: 'POST', body: { review_id: 'rev_sync1' } })

    act(() => stream.push(DEMO_RUN_SCENARIO.slice(reviewIndex + 1)))
    expect(await screen.findByRole('heading', { level: 1, name: 'Votre app est prête' })).toBeInTheDocument()
    // mode API : le lien d'aperçu (https) est proposé, dans un nouvel onglet
    expect(screen.getByRole('link', { name: 'Ouvrir mon app dans GoodBarber' })).toHaveAttribute('href', 'https://preview.example/jardins-du-golfe')
    expect(screen.getByRole('link', { name: 'Voir comment elle a été construite' })).toHaveAttribute('href', '/studio?project=prj_demo&run=run_demo1')
    // métriques lues sur GET /api/runs/{id}/scores
    expect(await screen.findByRole('region', { name: 'Score de préparation' })).toBeInTheDocument()
    expect(calls.some((call) => call.url === '/api/runs/run_demo1/scores' && call.method === 'GET')).toBe(true)
  })

  it('route de lancement absente (404) : message clair, le formulaire reste rempli', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
    renderApp('/generate', { source: 'api' })
    await screen.findByRole('heading', { level: 1 })
    await fillAndCreate({ name: 'Hôtel' })
    expect(await screen.findByRole('alert')).toHaveTextContent('La génération automatique n’est pas encore disponible sur ce serveur.')
    // le récapitulatif reste affiché, réponses conservées
    expect(screen.getByRole('button', { name: /^Nom\s: Hôtel/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Créer mon app' })).toBeEnabled()
  })

  it('échec du run : la scène se calme (fond figé), « Réessayer » ramène au formulaire pré-rempli', async () => {
    FakeEventSource.instances = []
    vi.stubGlobal('EventSource', FakeEventSource)
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/projects') return new Response(JSON.stringify({ project_id: 'prj_demo' }), { status: 201 })
        if (url === '/api/runs') return new Response(JSON.stringify({ run_id: 'run_demo1' }), { status: 201 })
        return new Response('{}', { status: 404 })
      }),
    )
    renderApp('/generate', { source: 'api' })
    await screen.findByRole('heading', { level: 1 })
    await fillAndCreate({ links: ['facebook.example/hotel'] })
    await waitFor(() => expect(FakeEventSource.instances.length).toBeGreaterThan(0))
    const stream = FakeEventSource.instances.at(-1)!
    const crawlIndex = DEMO_RUN_SCENARIO.findIndex((event) => event.node === 'crawl')
    const last = DEMO_RUN_SCENARIO[crawlIndex]
    act(() =>
      stream.push([
        ...DEMO_RUN_SCENARIO.slice(0, crawlIndex + 1),
        { ...last, seq: last.seq + 1, type: 'run_failed', node: 'crawl', message: 'Échec', data: {} },
      ]),
    )
    expect(await screen.findByRole('heading', { level: 1, name: 'Un problème est survenu' })).toBeInTheDocument()
    expect(screen.getByTestId('scene-secondary')).toHaveTextContent('Rien n’a été publié')
    expect(screen.getByRole('link', { name: 'Voir ce qui s’est passé' })).toHaveAttribute('href', '/studio?project=prj_demo&run=run_demo1')

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    // retour sur le récapitulatif, réponses conservées ; la ligne des liens ramène à l'étape, pastille comprise
    expect(await screen.findByRole('heading', { level: 1, name: 'Prêt à créer votre app\u202F?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Autres liens\s: facebook\.example\/hotel/ }))
    expect(await screen.findByRole('textbox', { name: stepTitle('links') })).toHaveValue('')
    expect(within(screen.getByRole('list', { name: 'Liens ajoutés' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['facebook.example/hotel'])
  })
})
