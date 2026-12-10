import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EventSourceLike } from '../api/events'
import { ASSEMBLY_PACING } from '../features/create/assembly'
import { SCENE_PACING } from '../features/create/scene'
import { GOODBARBER_CREATE_URL } from '../features/create/templates'
import { fixtures } from '../fixtures'
import { DEMO_RUN_SCENARIO } from '../fixtures/scenarios/demoRun'
import { renderApp } from './render'

/** Rythmes d'affichage à zéro (P10E : file des phrases ; P10F : mode API et assemblage), puis valeurs d'origine. */
const PACING_DEFAULTS = { scene: { ...SCENE_PACING }, assembly: { ...ASSEMBLY_PACING } }
function fastPacing() {
  Object.assign(SCENE_PACING, { minBeatMs: 0, liveMinBeatMs: 0 })
  Object.assign(ASSEMBLY_PACING, { liveGapMs: 0, demoGapMs: 0, paletteHoldMs: 0, fontHoldMs: 0, headlineHoldMs: 0, handoffHoldMs: 0 })
}
function restorePacing() {
  Object.assign(SCENE_PACING, PACING_DEFAULTS.scene)
  Object.assign(ASSEMBLY_PACING, PACING_DEFAULTS.assembly)
}

const cards = () => within(screen.getByRole('list', { name: 'App types' })).getAllByRole('button')

describe('page 1 : clone de la page « Create » (/)', () => {
  it('affiche la page de référence, sans la navigation du Studio', async () => {
    renderApp('/?order=fixed')
    expect(await screen.findByRole('heading', { level: 1, name: 'What kind of app are you building?' })).toBeInTheDocument()
    expect(screen.getByText(/Pick the closest match/)).toBeInTheDocument()
    const steps = within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem')
    expect(steps.map((step) => step.textContent)).toEqual(['1Start', '2Look', '3Navigation', '4Name', '5Account'])
    expect(steps[0]).toHaveAttribute('aria-current', 'step')
    expect(screen.getByRole('img', { name: 'Android' })).toBeInTheDocument()
    expect(cards()).toHaveLength(19)
    expect(cards()[0]).toHaveTextContent('Events')
    expect(screen.getByTestId('phone-placeholder')).toHaveTextContent('Choose an app type to start')
    expect(screen.queryByRole('link', { name: /Next/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Navigation principale' })).not.toBeInTheDocument()
    expect(screen.queryByRole('note', { name: "Données d'exemple" })).not.toBeInTheDocument()
    // aucune ressource chargée depuis un autre domaine
    for (const img of document.querySelectorAll('img')) expect(img.getAttribute('src')).toMatch(/^\/gb-create\//)
  })

  it('filtres fonctionnels : Content (14), eCommerce (5), All (19)', async () => {
    renderApp('/?order=fixed')
    await screen.findByRole('heading', { level: 1 })
    const filters = within(screen.getByRole('group', { name: 'Filter app types' }))
    expect(filters.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(filters.getByRole('button', { name: 'Content' }))
    expect(cards()).toHaveLength(14)
    expect(filters.getByRole('button', { name: 'Content' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(filters.getByRole('button', { name: 'eCommerce' }))
    expect(cards().map((card) => card.querySelector('.gb-card-label')?.textContent)).toEqual([
      'Grocery',
      'eCommerce',
      'Restaurant',
      'Local delivery + pickup',
      'Other Shop',
    ])
    fireEvent.click(filters.getByRole('button', { name: 'All' }))
    expect(cards()).toHaveLength(19)
  })

  it('sélection d’une carte : bordure, téléphone mis à jour, « Next » vers la vraie page GoodBarber', async () => {
    renderApp('/?order=fixed')
    await screen.findByRole('heading', { level: 1 })
    const tourism = cards().find((card) => card.textContent?.startsWith('Tourism'))!
    expect(tourism).toHaveAccessibleDescription('Provide information on local destinations, events and restaurants.')
    fireEvent.click(tourism)
    expect(tourism).toHaveAttribute('aria-pressed', 'true')
    expect(tourism).toHaveClass('is-selected')
    expect(screen.getByTestId('template-preview')).toHaveAttribute('src', '/gb-create/previews/165.webp')
    expect(screen.queryByTestId('phone-placeholder')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Next' })).toHaveAttribute('href', GOODBARBER_CREATE_URL)
  })

  it('ordre aléatoire par défaut (comme la référence), mêmes 19 cartes', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0)
    renderApp('/')
    await screen.findByRole('heading', { level: 1 })
    expect(cards()).toHaveLength(19)
    expect(cards()[0]).not.toHaveTextContent('Events')
    random.mockRestore()
  })

  it('?order=<ids> place ces modèles en tête, les autres gardent leur ordre', async () => {
    renderApp('/?order=200,167')
    await screen.findByRole('heading', { level: 1 })
    expect(cards()).toHaveLength(19)
    expect(cards()[0]).toHaveTextContent('Restaurant')
    expect(cards()[1]).toHaveTextContent('School')
    expect(cards()[2]).toHaveTextContent('Events')
  })

  it('le bouton ajouté mène à /generate', async () => {
    const { router } = renderApp('/?order=fixed')
    const link = await screen.findByRole('link', { name: 'Already online? Generate your app automatically' })
    fireEvent.click(link)
    expect(await screen.findByRole('heading', { level: 1, name: 'Tell us who you are' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/generate')
  })
})

describe('page 2 : formulaire sur un seul écran (/generate)', () => {
  const submitButton = () => screen.getByRole('button', { name: 'Generate my app' })
  const refsInput = () => screen.getByLabelText(/Other references/)

  it('en-tête sans barre d’étapes, titre court, retour, « Demo data », iPhone des apps GoodBarber, bouton dans le flux', async () => {
    const { container } = renderApp('/generate')
    expect(await screen.findByRole('heading', { level: 1, name: 'Tell us who you are' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Steps' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Back to templates' })).toHaveAttribute('href', '/')
    expect(screen.getByText('Demo data')).toBeInTheDocument()
    // P10F : iPhone réaliste qui présente les apps GoodBarber (carrousel des captures)
    const phone = within(screen.getByRole('complementary', { name: 'App preview' }))
    expect(phone.getByTestId('device-iphone')).toBeInTheDocument()
    expect(phone.getByTestId('form-phone')).toHaveAttribute('data-mode', 'carousel')
    expect(phone.getByTestId('carousel-shot')).toHaveAttribute('src', '/gb-create/previews/176.webp')
    expect(screen.queryByRole('navigation', { name: 'Navigation principale' })).not.toBeInTheDocument()
    // le bouton est sous le formulaire, pas dans un pied de page fixe
    expect(submitButton().closest('form')).toBe(screen.getByRole('form', { name: 'Tell us who you are' }))
    expect(container.querySelector('.gb-footer')).toBeNull()
    // Name et Website côte à côte ; Description sur 3 lignes
    expect(screen.getByLabelText('Name').closest('.gb-gen-row')).toBe(screen.getByLabelText('Website').closest('.gb-gen-row'))
    expect(screen.getByLabelText(/Description/)).toHaveAttribute('rows', '3')
  })

  it('aucun champ rempli : bouton désactivé, erreur annoncée ; un nom suffit à l’activer', async () => {
    renderApp('/generate')
    await screen.findByRole('heading', { level: 1 })
    expect(submitButton()).toBeDisabled()
    const name = screen.getByLabelText('Name')
    fireEvent.blur(name)
    expect(await screen.findByRole('alert')).toHaveTextContent('Add at least a name, a website or a link.')
    expect(name).toHaveAccessibleDescription('Add at least a name, a website or a link.')
    fireEvent.change(name, { target: { value: 'Hôtel Les Jardins du Golfe' } })
    expect(submitButton()).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('URL invalide : erreur courte annoncée sous le champ, bouton désactivé jusqu’à correction', async () => {
    renderApp('/generate')
    await screen.findByRole('heading', { level: 1 })
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Hôtel' } })
    const website = screen.getByLabelText('Website')
    fireEvent.change(website, { target: { value: 'pas une url' } })
    fireEvent.blur(website)
    expect(website).toHaveAttribute('aria-invalid', 'true')
    expect(website).toHaveAccessibleDescription('Enter a valid web address.')
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid web address.')
    expect(submitButton()).toBeDisabled()
    fireEvent.change(website, { target: { value: 'jardins-du-golfe.example' } })
    expect(website).not.toHaveAttribute('aria-invalid')
    expect(submitButton()).toBeEnabled()
  })

  it('références en pastilles, au clavier : Entrée et virgule ajoutent, Retour arrière et × retirent', async () => {
    renderApp('/generate')
    await screen.findByRole('heading', { level: 1 })
    const input = refsInput()
    fireEvent.change(input, { target: { value: 'facebook.example/hotel' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    const added = () => within(screen.getByRole('list', { name: 'References added' })).getAllByRole('listitem').map((item) => item.textContent)
    expect(added()).toEqual(['facebook.example/hotel'])
    expect(input).toHaveValue('')
    expect(submitButton()).toBeEnabled()

    fireEvent.change(input, { target: { value: 'instagram.example/hotel' } })
    fireEvent.keyDown(input, { key: ',' })
    expect(added()).toEqual(['facebook.example/hotel', 'instagram.example/hotel'])

    // invalide : reste dans le champ, erreur annoncée, bouton désactivé
    fireEvent.change(input, { target: { value: 'nope' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(input).toHaveValue('nope')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid web address.')
    expect(submitButton()).toBeDisabled()
    fireEvent.change(input, { target: { value: '' } })
    expect(submitButton()).toBeEnabled()

    // doublon : même règle qu'avant
    fireEvent.change(input, { target: { value: 'https://facebook.example/hotel' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByRole('alert')).toHaveTextContent('This link is already in the form.')
    fireEvent.change(input, { target: { value: '' } })

    fireEvent.keyDown(input, { key: 'Backspace' })
    expect(added()).toEqual(['facebook.example/hotel'])
    fireEvent.click(screen.getByRole('button', { name: 'Remove facebook.example/hotel' }))
    expect(screen.queryByRole('list', { name: 'References added' })).not.toBeInTheDocument()
    expect(input).toHaveFocus()
    expect(submitButton()).toBeDisabled()
  })

  it('coller plusieurs liens les ajoute tous ; un lien saisi sans Entrée est ajouté en quittant le champ', async () => {
    renderApp('/generate')
    await screen.findByRole('heading', { level: 1 })
    const input = refsInput()
    fireEvent.paste(input, { clipboardData: { getData: () => 'a.example/x, b.example/y\nc.example' } })
    const added = () => within(screen.getByRole('list', { name: 'References added' })).getAllByRole('listitem').map((item) => item.textContent)
    expect(added()).toEqual(['a.example/x', 'b.example/y', 'c.example'])
    fireEvent.change(input, { target: { value: 'd.example' } })
    fireEvent.blur(input)
    expect(added()).toEqual(['a.example/x', 'b.example/y', 'c.example', 'd.example'])
  })

  it('site web saisi après une pastille identique : la pastille est signalée (validation inchangée)', async () => {
    renderApp('/generate')
    await screen.findByRole('heading', { level: 1 })
    const input = refsInput()
    fireEvent.change(input, { target: { value: 'hotel.example' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    fireEvent.change(screen.getByLabelText('Website'), { target: { value: 'hotel.example' } })
    expect(screen.getByRole('alert')).toHaveTextContent('This link is already in the form.')
    expect(within(screen.getByRole('list', { name: 'References added' })).getByRole('listitem')).toHaveTextContent('hotel.example (error)')
    expect(submitButton()).toBeDisabled()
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
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Hôtel Les Jardins du Golfe' } })
    fireEvent.change(screen.getByLabelText('Website'), { target: { value: 'jardins-du-golfe.example' } })
    const recorder = recordBeats()
    fireEvent.click(screen.getByRole('button', { name: 'Generate my app' }))

    // le rejeu s'arrête sur la validation humaine : la carte apparaît et prend le focus
    const card = await screen.findByRole('region', { name: 'Your app is ready for review' })
    await waitFor(() => expect(card).toHaveFocus())
    expect(screen.getByRole('heading', { level: 1, name: 'Take a look at your app' })).toBeInTheDocument()
    expect(screen.getByTestId('scene-step')).toHaveTextContent('Step 4 of 5: Building')
    expect(screen.queryByRole('form', { name: 'Tell us who you are' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Generate my app' })).not.toBeInTheDocument()
    // plus de liste d'étapes ni de barre de progression
    expect(screen.queryByRole('list', { name: 'Steps' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('progress-research')).not.toBeInTheDocument()
    expect(screen.getByTestId('aurora')).toHaveAttribute('data-tone', 'hot')
    expect(screen.getByText('Demo data')).toBeInTheDocument()
    // téléphone : l'app conçue, sans badges d'origine ni outils du Studio
    const phone = await screen.findByRole('region', { name: `Preview of your app “${fixtures.appBlueprint.app_identity.name}”` })
    expect(screen.queryByRole('switch', { name: 'Afficher les origines' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('font-note')).not.toBeInTheDocument()
    expect(within(phone).queryByTestId('generated-notice')).not.toBeInTheDocument()
    expect(phone).not.toHaveTextContent(/mode Exemples|manquant|asset_|sec_|https?:\/\//)

    fireEvent.click(within(card).getByRole('button', { name: 'Looks good' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Your app is ready' })).toBeInTheDocument()
    recorder.stop()
    // file d'attente : chaque étape est montrée, dans l'ordre, même en rejeu instantané
    expect(recorder.beats).toEqual(['info', 'research', 'design', 'review', 'building', 'ready'])
    expect(screen.getByTestId('scene-step')).toHaveTextContent('Step 5 of 5: Ready')
    expect(screen.queryByRole('region', { name: 'Your app is ready for review' })).not.toBeInTheDocument()
    // exemple : pas de vraie app, le bouton est désactivé avec une explication
    const open = screen.getByRole('button', { name: 'Open my app in GoodBarber' })
    expect(open).toBeDisabled()
    expect(open).toHaveAccessibleDescription('This is an example: no real app was created.')

    fireEvent.click(screen.getByRole('link', { name: 'See how it was built' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Studio' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/studio')
    expect(await screen.findAllByText('run terminé')).not.toHaveLength(0)
  })

  it('les lignes secondaires ne reprennent que les chiffres des événements ; la phrase principale est annoncée', async () => {
    renderApp('/generate?replay=instant')
    await screen.findByRole('heading', { level: 1 })
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Hôtel' } })
    const secondaries: string[] = []
    const observer = new MutationObserver(() => {
      for (const node of document.querySelectorAll('[data-testid="scene-secondary"]')) {
        const text = node.textContent ?? ''
        if (text && !secondaries.includes(text)) secondaries.push(text)
      }
    })
    observer.observe(document.body, { subtree: true, childList: true, characterData: true })
    fireEvent.click(screen.getByRole('button', { name: 'Generate my app' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Looks good' }))
    await waitFor(() => expect(document.querySelector('[data-beat]')).toHaveAttribute('data-beat', 'ready'))
    observer.disconnect()
    expect(secondaries).toContain('Reading what you told us')
    expect(secondaries).toContain('We made 2 changes in GoodBarber')
    expect(secondaries.at(-1)).toBe('This is an example: no real app was created.')
    expect(screen.getByTestId('scene-headline').closest('[aria-live="polite"]')).not.toBeNull()
  })

  it('?aurora=flat : repli du fond sans effet cannelé', async () => {
    renderApp('/generate?replay=instant&aurora=flat')
    await screen.findByRole('heading', { level: 1 })
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Hôtel' } })
    fireEvent.click(screen.getByRole('button', { name: 'Generate my app' }))
    const aurora = await screen.findByTestId('aurora')
    expect(aurora).toHaveAttribute('data-effect', 'flat')
    expect(aurora.querySelector('filter')).toBeNull()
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
        return new Response('{}', { status: 404 })
      }),
    )
    const { router } = renderApp('/generate', { source: 'api' })
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByText('Demo data')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Hôtel' } })
    fireEvent.change(screen.getByLabelText('Website'), { target: { value: 'jardins-du-golfe.example' } })
    // lien saisi sans Entrée : envoyé quand même
    fireEvent.change(screen.getByLabelText(/Other references/), { target: { value: 'https://facebook.example/hotel' } })
    fireEvent.click(screen.getByRole('button', { name: 'Generate my app' }))

    await waitFor(() => expect(router.state.location.search).toBe('?project=prj_demo&run=run_demo1'))
    expect(calls[0]).toEqual({
      url: '/api/projects',
      method: 'POST',
      body: {
        schema_version: '2.0.0',
        entity_name: 'Hôtel',
        description: null,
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
    fireEvent.click(await screen.findByRole('button', { name: 'Looks good' }))
    await waitFor(() => expect(calls.some((call) => call.url === '/api/runs/run_demo1/approve')))
    expect(calls.find((call) => call.url.endsWith('/approve'))).toEqual({ url: '/api/runs/run_demo1/approve', method: 'POST', body: { review_id: 'rev_sync1' } })

    act(() => stream.push(DEMO_RUN_SCENARIO.slice(reviewIndex + 1)))
    expect(await screen.findByRole('heading', { level: 1, name: 'Your app is ready' })).toBeInTheDocument()
    // mode API : le lien d'aperçu (https) est proposé, dans un nouvel onglet
    expect(screen.getByRole('link', { name: 'Open my app in GoodBarber' })).toHaveAttribute('href', 'https://preview.example/jardins-du-golfe')
    expect(screen.getByRole('link', { name: 'See how it was built' })).toHaveAttribute('href', '/studio?project=prj_demo&run=run_demo1')
  })

  it('route de lancement absente (404) : message clair, le formulaire reste rempli', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
    renderApp('/generate', { source: 'api' })
    await screen.findByRole('heading', { level: 1 })
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Hôtel' } })
    fireEvent.click(screen.getByRole('button', { name: 'Generate my app' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Automatic generation is not available yet on this server.')
    expect(screen.getByLabelText('Name')).toHaveValue('Hôtel')
  })

  it('échec du run : la scène se calme (fond figé), « Try again » ramène au formulaire pré-rempli', async () => {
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
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Hôtel' } })
    const refs = screen.getByLabelText(/Other references/)
    fireEvent.change(refs, { target: { value: 'facebook.example/hotel' } })
    fireEvent.keyDown(refs, { key: 'Enter' })
    fireEvent.click(screen.getByRole('button', { name: 'Generate my app' }))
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
    expect(await screen.findByRole('heading', { level: 1, name: 'Something went wrong' })).toBeInTheDocument()
    expect(screen.getByTestId('aurora')).toHaveAttribute('data-paused', 'true')
    expect(screen.getByTestId('scene-secondary')).toHaveTextContent('Nothing was published.')
    expect(screen.getByRole('link', { name: 'See what happened' })).toHaveAttribute('href', '/studio?project=prj_demo&run=run_demo1')

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Tell us who you are' })).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Hôtel')
    expect(within(screen.getByRole('list', { name: 'References added' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['facebook.example/hotel'])
  })
})
