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
  { id: 'info', label: 'Vos infos' },
  { id: 'research', label: 'Recherche' },
  { id: 'design', label: 'Design' },
  { id: 'building', label: 'Construction' },
  { id: 'ready', label: 'Prête' },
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
          ? `Nous avons trouvé votre site et ${plural(others, 'autre source', 'autres sources')}`
          : 'Nous avons trouvé votre site'
        : `Nous avons trouvé ${plural(kept.length, 'source')} à votre sujet`,
    )
  }
  if (counters.documentsStored > 0) researchDetails.push(`Nous avons lu ${plural(counters.documentsStored, 'page')}`)
  if (counters.factsExtracted > 0) researchDetails.push(`Nous avons relevé ${plural(counters.factsExtracted, 'information')} à votre sujet`)
  if (counters.sourcesRejected > 0) {
    researchDetails.push(`Nous avons écarté ${plural(counters.sourcesRejected, 'source')} qui ne ${counters.sourcesRejected === 1 ? 'vous concernait' : 'vous concernaient'} pas`)
  }

  const designDetails: string[] = []
  if (completedNodes.has('brand_extraction')) designDetails.push('Nous avons choisi vos couleurs et polices')
  if (typeof extras.sectionCount === 'number' && extras.sectionCount > 0) {
    designDetails.push(`Nous avons organisé votre app en ${plural(extras.sectionCount, 'rubrique')}`)
  } else if (completedNodes.has('app_architect')) {
    designDetails.push('Nous avons organisé votre app en rubriques')
  }

  const buildingDetails: string[] = []
  if (waiting) buildingDetails.push('Votre app est prête à être vérifiée')
  if (approved) buildingDetails.push('Vous avez validé votre app')
  if (changes > 0) buildingDetails.push(`Nous avons fait ${plural(changes, 'modification')} dans GoodBarber`)
  if (previewReady) buildingDetails.push('L’aperçu de votre app est prêt')

  const headlines: Record<ClientStepId, Record<ClientStepStatus, string>> = {
    info: { pending: 'Dites-nous qui vous êtes', active: 'Nous lisons vos informations…', done: 'Nous avons vos informations', failed: 'Nous n’avons pas pu lire vos informations' },
    research: { pending: 'Nous allons vous chercher en ligne', active: 'Nous vous cherchons en ligne…', done: 'Nous vous avons cherché en ligne', failed: 'Nous n’avons pas pu terminer la recherche en ligne' },
    design: { pending: 'Nous allons concevoir votre app', active: 'Nous concevons votre app…', done: 'Nous avons conçu votre app', failed: 'Nous n’avons pas pu terminer la conception de votre app' },
    building: {
      pending: 'Nous allons construire votre app dans GoodBarber',
      active: waiting ? 'En attente de votre validation' : 'Nous construisons votre app dans GoodBarber…',
      done: 'Nous avons construit votre app dans GoodBarber',
      failed: 'Nous n’avons pas pu terminer la construction de votre app',
    },
    ready: { pending: 'Votre app sera prête', active: 'Votre app a été créée dans GoodBarber', done: 'Votre app est prête', failed: 'Votre app n’est pas prête' },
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
