import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { CostTimeCard } from '../components/studio/CostTimeCard'
import { DecisionsFeed } from '../components/studio/DecisionsFeed'
import { RunTimeline } from '../components/studio/RunTimeline'
import { SourcesPanel } from '../components/studio/SourcesPanel'
import { deriveRunState } from '../features/run/derive'
import { fixtures } from '../fixtures'
import { DEMO_RUN_SCENARIO } from '../fixtures/scenarios/demoRun'
import type { WorkflowEvent } from '../types/generated'
import { renderApp, preload } from './render'
import { setViewportWidth } from './setup'

// pages et téléphone chargés à la demande : importés avant les tests (voir preload dans render.tsx)
beforeAll(preload.studio)

const fullRun = deriveRunState(DEMO_RUN_SCENARIO)

describe('Studio en mode Exemples : rejeu du scénario', () => {
  // frise et carte temps/coût complètes : écran large hors projection (≥ 1600 px : version compacte, P10D)
  beforeEach(() => setViewportWidth(1440))

  it('instantané : frise, fil, sources et coût final', async () => {
    renderApp('/studio?replay=instant')
    expect(await screen.findByText('génération terminée')).toBeInTheDocument()

    // frise : étapes automatiques et intervention humaine, distinguées par forme + libellé
    const steps = screen.getByRole('list', { name: 'Étapes de la génération' })
    const human = within(steps).getByText('Validation · sync_approval').closest('[data-kind]')!
    expect(human).toHaveAttribute('data-kind', 'human')
    expect(human).toHaveTextContent('Humain')
    expect(human).toHaveTextContent('validée · attente 1 min')
    expect(steps.querySelectorAll('[data-kind="auto"]')).toHaveLength(13)

    // fil des décisions
    expect(screen.getByText(/J’écarte jardins-du-golfe-paris\.example/)).toBeInTheDocument()

    // sources : la source rejetée reste visible, avec son motif
    const rejected = await screen.findByTestId('rejected-sources')
    expect(rejected).toHaveTextContent('Sources rejetées (1)')
    expect(rejected).toHaveTextContent("Motif du rejet : Homonyme situé à Paris, sans lien avec l'entité")

    // coût : run-metrics arrivé, coût null affiché « non calculé »
    expect(await screen.findByText('final · run-metrics')).toBeInTheDocument()
    expect(screen.getByTestId('cost-total')).toHaveTextContent('non calculé')
  })

  it('x1 puis « Instantané » : valeurs provisoires, puis finales', async () => {
    renderApp('/studio')
    expect(await screen.findByText('provisoire · en direct')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'x1' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Instantané' }))
    expect(await screen.findByText('final · run-metrics')).toBeInTheDocument()
    expect(screen.getByText(`${DEMO_RUN_SCENARIO.length} événements reçus · dernier seq`, { exact: false })).toBeInTheDocument()
  })

  it('coupure simulée : « reconnexion… », puis reprise sans doublon ni perte', async () => {
    renderApp('/studio?replay=x4')
    const dropButton = await screen.findByRole('button', { name: 'Simuler une coupure' })
    await screen.findByText('Étape automatique', { exact: false }) // légende de la frise
    await screen.findByText(/Lecture de la saisie du projet/, {}, { timeout: 2000 })
    fireEvent.click(dropButton)
    expect(screen.getByText('reconnexion…')).toBeInTheDocument()
    expect(screen.getByText(/les événements déjà reçus sont conservés/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Instantané' }))
    expect(await screen.findByText('génération terminée', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByText('2 doublon(s) ignoré(s)')).toBeInTheDocument()
    expect(screen.getByText(`${DEMO_RUN_SCENARIO.length} événements reçus · dernier seq`, { exact: false })).toBeInTheDocument()
  })

  it('EvidenceLink ouvre l’artefact dans un panneau latéral, Échap le ferme', async () => {
    renderApp('/studio?replay=instant')
    const link = await screen.findByRole('button', { name: /source_registry:v1/ })
    fireEvent.click(link)
    const dialog = await screen.findByRole('dialog', { name: 'source_registry:v1' })
    expect(await within(dialog).findByText(/"primary_name": "Hôtel Les Jardins du Golfe"/)).toBeInTheDocument()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('RunTimeline', () => {
  it('le focus clavier sur une étape affiche son détail', () => {
    render(<RunTimeline run={fullRun} status="closed" />)
    const crawl = screen.getByText('crawl', { selector: 'span' }).closest('[data-kind]') as HTMLElement
    fireEvent.focus(crawl)
    const detail = screen.getByTestId('timeline-detail')
    expect(detail).toHaveTextContent('Étape automatique · crawl')
    expect(detail).toHaveTextContent('Durée40 s')
    expect(detail).toHaveTextContent('Coût0,02')
  })

  it('en direct : l’étape en cours est marquée', () => {
    const partial = deriveRunState(DEMO_RUN_SCENARIO.filter((e) => e.ts <= '2026-12-10T09:02:31Z'))
    render(<RunTimeline run={partial} status="open" />)
    const current = document.querySelector('[aria-current="step"]')
    expect(current).toHaveTextContent('crawl')
    expect(current).toHaveTextContent('en cours')
  })

  it('validation en attente : « en attente depuis », comptée à part dans le coût/temps', () => {
    const cut = DEMO_RUN_SCENARIO.findIndex((e) => e.type === 'review_required')
    const waiting = deriveRunState(DEMO_RUN_SCENARIO.slice(0, cut + 1))
    render(
      <>
        <RunTimeline run={waiting} status="open" />
        <CostTimeCard run={waiting} metrics={undefined} />
      </>,
    )
    const human = document.querySelector('[data-kind="human"]')!
    expect(human).toHaveAttribute('aria-current', 'step')
    expect(human.textContent).toMatch(/en attente depuis \d\d:\d\d:\d\d/)
    expect(screen.getByText('+ 1 en cours', { exact: false })).toBeInTheDocument()
  })

  it('états vides : connexion puis aucune étape', () => {
    const { rerender } = render(<RunTimeline run={deriveRunState([])} status="connecting" />)
    expect(screen.getByRole('status')).toHaveTextContent('Connexion au flux de la génération…')
    rerender(<RunTimeline run={deriveRunState([])} status="closed" />)
    expect(screen.getByText('Aucune étape pour l’instant')).toBeInTheDocument()
  })
})

describe('DecisionsFeed', () => {
  // sans artifact_ref : pas de lien vers l'API, donc pas besoin des fournisseurs de données
  const plain = DEMO_RUN_SCENARIO.map((event) => ({ ...event, artifact_ref: null }))

  it('filtres rapides : tout / décisions / avertissements', () => {
    render(<DecisionsFeed events={plain} status="closed" />)
    const list = screen.getByRole('list', { name: 'Événements de la génération' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(DEMO_RUN_SCENARIO.length)
    fireEvent.click(screen.getByRole('button', { name: 'Avertissements' }))
    expect(within(list).getAllByRole('listitem').map((li) => li.dataset.type)).toEqual(['warning', 'warning'])
    fireEvent.click(screen.getByRole('button', { name: 'Décisions' }))
    const types = within(list).getAllByRole('listitem').map((li) => li.dataset.type)
    expect(new Set(types)).toEqual(new Set(['decision_explained', 'review_required', 'review_resolved']))
  })

  it('les types importants ressortent ; un résumé discret est annoncé', () => {
    render(<DecisionsFeed events={plain} status="closed" />)
    const warning = screen.getByText(/Aucun profil social/).closest('li')!
    expect(warning.className).toMatch(/border-l-origin-inferred/)
    // une seule région aria-live, sur le résumé (pas sur chaque ligne)
    expect(document.querySelectorAll('[aria-live]')).toHaveLength(1)
    expect(document.querySelector('[aria-live]')).toHaveTextContent('Génération terminée : Run terminé en 6 min 30 s')
  })

  it('défilement vers le haut : défilement automatique suspendu, bouton « Revenir au direct »', () => {
    render(<DecisionsFeed events={plain} status="open" />)
    const list = screen.getByRole('list', { name: 'Événements de la génération' })
    Object.defineProperty(list, 'scrollHeight', { configurable: true, value: 2000 })
    Object.defineProperty(list, 'clientHeight', { configurable: true, value: 400 })
    list.scrollTop = 300
    fireEvent.scroll(list)
    const back = screen.getByRole('button', { name: 'Revenir au direct' })
    fireEvent.click(back)
    expect(list.scrollTop).toBe(2000)
    expect(screen.queryByRole('button', { name: 'Revenir au direct' })).not.toBeInTheDocument()
  })

  it('reste utilisable avec 500 événements', () => {
    const many: WorkflowEvent[] = Array.from({ length: 500 }, (_, i) => ({ ...plain[i % plain.length], seq: i + 1 }))
    const { rerender } = render(<DecisionsFeed events={many} status="open" />)
    const list = screen.getByRole('list', { name: 'Événements de la génération' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(500)
    act(() => rerender(<DecisionsFeed events={[...many, { ...plain[0], seq: 501 }]} status="open" />))
    expect(within(list).getAllByRole('listitem')).toHaveLength(501)
  })

  it('états : connexion, vide, erreur', () => {
    const { rerender } = render(<DecisionsFeed events={[]} status="connecting" />)
    expect(screen.getByRole('status')).toHaveTextContent('Connexion au flux de la génération…')
    rerender(<DecisionsFeed events={[]} status="closed" />)
    expect(screen.getByText('Aucun événement')).toBeInTheDocument()
    rerender(<DecisionsFeed events={[]} status="closed" error="Flux interrompu : 10 tentatives" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Flux interrompu : 10 tentatives')
  })
})

describe('SourcesPanel + CoverageBar sur la fixture source-registry', () => {
  it('entité, groupes, open data, couverture et source rejetée avec son motif', () => {
    render(<SourcesPanel registry={fixtures.sourceRegistry} liveSources={[]} />)
    expect(screen.getByText('Hôtel Les Jardins du Golfe')).toBeInTheDocument()
    expect(screen.getByText('confirmée')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Données ouvertes' })).toHaveTextContent('Licence Ouverte / Open Licence version 2.0')
    expect(screen.getByRole('region', { name: 'Site officiel' })).toHaveTextContent('trouvée via saisie utilisateur')

    const coverage = screen.getByTestId('coverage-bar')
    expect(coverage).toHaveTextContent('3découvertes')
    expect(coverage).toHaveTextContent('2collectées')
    expect(coverage).toHaveTextContent('1rejetées')
    expect(coverage).toHaveTextContent('Réseaux sociaux')
    expect(coverage).toHaveTextContent('Presse')

    const rejected = screen.getByTestId('rejected-sources')
    expect(rejected.tagName).toBe('DETAILS')
    expect(rejected).not.toHaveAttribute('open')
    expect(rejected).toHaveTextContent('jardins-du-golfe-paris.example')
    expect(rejected).toHaveTextContent("Motif du rejet : Homonyme situé à Paris, sans lien avec l'entité")
    expect(rejected).toHaveTextContent('trouvée via Tavily « "Jardins du Golfe" hôtel »')
  })

  it('en direct, avant le registre : sources des événements, couverture provisoire', () => {
    const partial = deriveRunState(DEMO_RUN_SCENARIO.slice(0, 9))
    render(<SourcesPanel registry={undefined} liveSources={partial.liveSources} />)
    expect(screen.getByText(/Résolution de l’entité : en cours/)).toBeInTheDocument()
    expect(screen.getByText('provisoire')).toBeInTheDocument()
    expect(screen.getByTestId('rejected-sources')).toHaveTextContent('Motif du rejet : Homonyme situé à Paris')
  })

  it('états : chargement, vide, erreur', () => {
    const { rerender } = render(<SourcesPanel registry={undefined} liveSources={[]} loading />)
    expect(screen.getByRole('status')).toHaveTextContent('Chargement des sources…')
    rerender(<SourcesPanel registry={undefined} liveSources={[]} />)
    expect(screen.getByText('Aucune source pour l’instant')).toBeInTheDocument()
    rerender(<SourcesPanel registry={undefined} liveSources={[]} error={new Error('boum')} />)
    expect(screen.getByRole('alert')).toHaveTextContent('boum')
  })
})

describe('CostTimeCard', () => {
  it('fixture run-metrics : valeurs finales, coût null affiché « non calculé », jamais 0', () => {
    render(<CostTimeCard run={fullRun} metrics={fixtures.runMetrics} />)
    expect(screen.getByText('final · run-metrics')).toBeInTheDocument()
    expect(screen.getByTestId('cost-total')).toHaveTextContent('non calculé')
    expect(screen.getByText('6 min 30 s')).toBeInTheDocument()
    expect(screen.getByText('5 min 30 s')).toBeInTheDocument()
    expect(screen.getByText('Aucune répartition fournie.')).toBeInTheDocument()
    expect(screen.getByText('config/pricing.json@TO_FILL')).toBeInTheDocument()
    // la fixture ne ventile pas l'attente humaine par étape : l'écart est signalé
    expect(screen.getByText(/ne comptent que 0 s d’attente humaine/)).toBeInTheDocument()
  })

  it('en direct : valeurs provisoires ; sans cost_update, coût « non communiqué »', () => {
    const early = deriveRunState(DEMO_RUN_SCENARIO.slice(0, 5))
    const { rerender } = render(<CostTimeCard run={early} metrics={undefined} />)
    expect(screen.getByText('provisoire · en direct')).toBeInTheDocument()
    expect(screen.getByTestId('cost-total')).toHaveTextContent('non communiqué')
    const later = deriveRunState(DEMO_RUN_SCENARIO.filter((e) => e.ts <= '2026-12-10T09:02:40Z'))
    rerender(<CostTimeCard run={later} metrics={undefined} />)
    expect(screen.getByTestId('cost-total')).toHaveTextContent('0,02')
  })

  it('avec une répartition par poste', () => {
    const metrics = { ...fixtures.runMetrics, totals: { ...fixtures.runMetrics.totals, cost_usd: 0.42, cost_breakdown: { llm: 0.4, firecrawl: 0.02 } } }
    render(<CostTimeCard run={fullRun} metrics={metrics} />)
    expect(screen.getByTestId('cost-total')).toHaveTextContent('0,42')
    expect(screen.getByText('llm')).toBeInTheDocument()
    expect(screen.getByText('firecrawl')).toBeInTheDocument()
  })

  it('run pas démarré : état vide', () => {
    render(<CostTimeCard run={deriveRunState([])} metrics={undefined} />)
    expect(screen.getByText('Pas encore de mesure')).toBeInTheDocument()
  })
})
