/**
 * Les 5 étapes montrées au client sur /generate, et la table `node` → étape (SEUL endroit où elle est écrite).
 *
 * | Étape client | Nœuds du graphe (docs/ARCHITECTURE.md §4) |
 * |---|---|
 * | Your info | intake |
 * | Research  | source_discovery, crawl_plan, crawl, mechanical_extraction, semantic_extraction, consolidation, gap_filler |
 * | Design    | brand_extraction, business_dna, review_dna, mobile_strategy, content_architecture, app_architect, review_blueprint |
 * | Building  | sync_planner, sync_approval, goodbarber_sync, qa, report |
 * | Ready     | aucun nœud : atteinte à `run_completed` |
 *
 * Un nœud absent de la table ne fait pas avancer la barre (il reste visible dans le Studio).
 * `brand_extraction` tourne en parallèle de l'extraction : « Research » et « Design » peuvent être en cours ensemble ;
 * la barre d'étapes montre alors la plus avancée.
 *
 * Phrases : uniquement des chiffres lus dans les événements (compteurs de `deriveRunState`) ou dans le blueprint
 * annoncé ; si une donnée manque, la phrase reste générale. Aucun terme technique.
 */
import type { DerivedRunState } from '../run/derive'
import { readString } from '../run/eventData'
import type { WorkflowEvent } from '../../types/generated'

export const CLIENT_STEPS = [
  { id: 'info', label: 'Your info' },
  { id: 'research', label: 'Research' },
  { id: 'design', label: 'Design' },
  { id: 'building', label: 'Building' },
  { id: 'ready', label: 'Ready' },
] as const

export type ClientStepId = (typeof CLIENT_STEPS)[number]['id']

export const NODE_TO_CLIENT_STEP: Readonly<Record<string, Exclude<ClientStepId, 'ready'>>> = {
  intake: 'info',
  source_discovery: 'research',
  crawl_plan: 'research',
  crawl: 'research',
  mechanical_extraction: 'research',
  semantic_extraction: 'research',
  consolidation: 'research',
  gap_filler: 'research',
  brand_extraction: 'design',
  business_dna: 'design',
  review_dna: 'design',
  mobile_strategy: 'design',
  content_architecture: 'design',
  app_architect: 'design',
  review_blueprint: 'design',
  sync_planner: 'building',
  sync_approval: 'building',
  goodbarber_sync: 'building',
  qa: 'building',
  report: 'building',
}

export type ClientStepStatus = 'pending' | 'active' | 'done' | 'failed'

export interface ClientStepView {
  id: ClientStepId
  label: string
  status: ClientStepStatus
  /** Phrase principale (toujours présente). */
  headline: string
  /** Phrases avec chiffres, seulement quand la donnée existe. */
  details: string[]
}

export interface ClientProgress {
  steps: ClientStepView[]
  /** Index (0–4) de l'étape mise en avant dans la barre d'étapes. */
  currentIndex: number
  /** Demande de validation en attente (review_required sans review_resolved). */
  waitingReview: { reviewId: string | null; message: string } | null
  completed: boolean
  failed: boolean
}

const indexOf = (id: ClientStepId) => CLIENT_STEPS.findIndex((step) => step.id === id)
const plural = (count: number, word: string, pluralWord = `${word}s`) => `${count} ${count === 1 ? word : pluralWord}`

/** Données complémentaires lues hors des événements (artefacts annoncés). */
export interface ClientProgressExtras {
  /** Nombre de rubriques du blueprint annoncé, si lu. */
  sectionCount?: number | null
}

/** Opérations GoodBarber vérifiées (dédoublonnées par `operation_id`) : ligne secondaire, et indicateur du téléphone (P10F). */
export function verifiedChanges(events: readonly WorkflowEvent[]): number {
  const ids = new Set<string>()
  let anonymous = 0
  for (const event of events) {
    if (event.type !== 'sync_operation' || readString(event, 'status') !== 'verified') continue
    const id = readString(event, 'operation_id')
    if (id) ids.add(id)
    else anonymous += 1
  }
  return ids.size + anonymous
}

/** Vue client d'un run : statut et phrases de chacune des 5 étapes. */
export function clientProgress(run: DerivedRunState, events: readonly WorkflowEvent[], extras: ClientProgressExtras = {}): ClientProgress {
  const started = new Set<ClientStepId>()
  const running = new Set<ClientStepId>()
  const failedSteps = new Set<ClientStepId>()
  const completedNodes = new Set<string>()

  for (const step of run.steps) {
    const clientStep = NODE_TO_CLIENT_STEP[step.node]
    if (!clientStep) continue
    started.add(clientStep)
    if (step.status === 'running') running.add(clientStep)
    if (step.status === 'failed') failedSteps.add(clientStep)
    if (step.status === 'completed') completedNodes.add(step.node)
  }
  const waiting = run.interventions.findLast((item) => item.status === 'waiting') ?? null
  for (const item of run.interventions) {
    const clientStep = NODE_TO_CLIENT_STEP[item.node]
    if (!clientStep) continue
    started.add(clientStep)
    if (item.status === 'waiting') running.add(clientStep)
  }

  const completed = run.status === 'completed'
  const failed = run.status === 'failed'
  if (failed && failedSteps.size === 0) {
    // run_failed sans node_failed : l'étape la plus avancée porte l'échec
    const last = [...started].sort((a, b) => indexOf(b) - indexOf(a))[0]
    failedSteps.add(last ?? 'info')
  }
  const furthest = completed ? indexOf('ready') : Math.max(0, ...[...started].map(indexOf))

  const statusOf = (id: ClientStepId): ClientStepStatus => {
    if (completed) return id === 'ready' ? 'active' : 'done'
    if (failedSteps.has(id)) return 'failed'
    if (running.has(id)) return 'active'
    if (!started.has(id)) return id === 'info' && run.status !== 'idle' ? 'active' : 'pending'
    // étape commencée, plus rien en cours : terminée si une étape plus avancée a démarré, sinon encore active
    return indexOf(id) < furthest ? 'done' : 'active'
  }

  const { counters } = run
  const kept = run.liveSources.filter((source) => source.status !== 'rejected')
  const hasWebsite = kept.some((source) => source.sourceType === 'official_website')
  const changes = verifiedChanges(events)
  const approved = run.interventions.some((item) => item.status === 'resolved' && item.decision === 'approved')
  const previewReady = events.some((event) => event.type === 'preview_updated')

  const researchDetails: string[] = []
  if (kept.length > 0) {
    const others = kept.length - 1
    researchDetails.push(
      hasWebsite
        ? others > 0
          ? `We found your website and ${plural(others, 'other source')}`
          : 'We found your website'
        : `We found ${plural(kept.length, 'source')} about you`,
    )
  }
  if (counters.documentsStored > 0) researchDetails.push(`We read ${plural(counters.documentsStored, 'page')}`)
  if (counters.factsExtracted > 0) researchDetails.push(`We noted ${plural(counters.factsExtracted, 'fact')} about you`)
  if (counters.sourcesRejected > 0) {
    researchDetails.push(`We set aside ${plural(counters.sourcesRejected, 'source')} that ${counters.sourcesRejected === 1 ? 'was' : 'were'} not about you`)
  }

  const designDetails: string[] = []
  if (completedNodes.has('brand_extraction')) designDetails.push('We picked your colors and fonts')
  if (typeof extras.sectionCount === 'number' && extras.sectionCount > 0) {
    designDetails.push(`We organised your app into ${plural(extras.sectionCount, 'section')}`)
  } else if (completedNodes.has('app_architect')) {
    designDetails.push('We organised your app into sections')
  }

  const buildingDetails: string[] = []
  if (waiting) buildingDetails.push('Your app is ready for review')
  if (approved) buildingDetails.push('You approved your app')
  if (changes > 0) buildingDetails.push(`We made ${plural(changes, 'change')} in GoodBarber`)
  if (previewReady) buildingDetails.push('Your app preview is ready')

  const headlines: Record<ClientStepId, Record<ClientStepStatus, string>> = {
    info: { pending: 'Tell us who you are', active: 'Reading your details…', done: 'We got your details', failed: 'We could not read your details' },
    research: { pending: 'We look for you online', active: 'Looking for you online…', done: 'We looked for you online', failed: 'We could not finish looking for you online' },
    design: { pending: 'We design your app', active: 'Designing your app…', done: 'We designed your app', failed: 'We could not finish designing your app' },
    building: {
      pending: 'We build your app in GoodBarber',
      active: waiting ? 'Waiting for your review' : 'Building your app in GoodBarber…',
      done: 'We built your app in GoodBarber',
      failed: 'We could not finish building your app',
    },
    ready: { pending: 'Your app will be ready', active: 'Your app has been created in GoodBarber', done: 'Your app is ready', failed: 'Your app is not ready' },
  }
  const detailsOf: Record<ClientStepId, string[]> = { info: [], research: researchDetails, design: designDetails, building: buildingDetails, ready: [] }

  const steps = CLIENT_STEPS.map(({ id, label }) => {
    const status = statusOf(id)
    return { id, label, status, headline: headlines[id][status], details: status === 'pending' ? [] : detailsOf[id] }
  })

  return {
    steps,
    currentIndex: failed ? Math.max(0, ...steps.flatMap((step, index) => (step.status === 'failed' ? [index] : []))) : furthest,
    // sans `data.review_id`, deriveRunState forme un id « node#seq » : il n'est pas transmis au backend
    waitingReview: waiting ? { reviewId: waiting.id.includes('#') ? null : waiting.id, message: waiting.message } : null,
    completed,
    failed,
  }
}
