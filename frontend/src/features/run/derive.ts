/**
 * État dérivé d'un run à partir de ses `workflow-event` (fonctions pures, testées).
 * Les événements servent à l'affichage en direct ; quand l'artefact `run-metrics` est disponible,
 * `applyRunMetrics` lui donne raison pour les durées et les coûts.
 */
import type { RunMetrics, WorkflowEvent } from '../../types/generated'
import { readNumber, readString } from './eventData'

export type StepStatus = 'running' | 'completed' | 'failed' | 'interrupted' | 'skipped'

/** Étape automatique (un nœud du graphe). */
export interface RunStep {
  kind: 'auto'
  node: string
  status: StepStatus
  /** seq de l'événement qui a fait apparaître l'étape (ordre d'exécution). */
  seq: number
  startedAt: string | null
  endedAt: string | null
  /** Durée connue (fin − début, ou `data.duration_ms`) ; en cours : temps écoulé jusqu'au dernier événement. */
  durationMs: number | null
  llmCalls: number | null | undefined
  costUsd: number | null | undefined
  /** D'où viennent la durée et les coûts : événements (provisoire) ou run-metrics (final). */
  source: 'events' | 'metrics'
}

/** Intervention humaine : une paire review_required / review_resolved. */
export interface HumanIntervention {
  kind: 'human'
  id: string
  node: string
  status: 'waiting' | 'resolved'
  seq: number
  message: string
  requestedAt: string
  resolvedAt: string | null
  /** Attente : résolution − demande ; en attente : temps écoulé jusqu'au dernier événement. */
  waitMs: number | null
  decision: string | undefined
  artifactRef: string | null
}

export type TimelineItem = RunStep | HumanIntervention

export interface LiveSource {
  key: string
  sourceId: string | undefined
  url: string | undefined
  domain: string | undefined
  displayName: string | undefined
  sourceType: string | undefined
  discoveryMethod: string | undefined
  status: string | undefined
  officiality: string | undefined
  relevance: number | null | undefined
  reason: string | undefined
  seq: number
}

export interface RunCounters {
  sourcesDiscovered: number
  sourcesRejected: number
  documentsStored: number
  factsExtracted: number
  quotesRejected: number
  warnings: number
}

/** Dernier coût connu (événements `cost_update`, cumulés pour le run). */
export interface CostSnapshot {
  seq: number
  ts: string
  costUsd: number | null | undefined
  llmCalls: number | null | undefined
  inputTokens: number | null | undefined
  outputTokens: number | null | undefined
}

export type RunStatus = 'idle' | 'running' | 'waiting_human' | 'completed' | 'failed'

export interface DerivedRunState {
  status: RunStatus
  startedAt: string | null
  endedAt: string | null
  /** Horloge du run : horodatage du dernier événement (pas l'heure de la machine : le replay reste exact). */
  clock: string | null
  steps: RunStep[]
  interventions: HumanIntervention[]
  /** Étapes automatiques et interventions humaines, dans l'ordre d'apparition. */
  timeline: TimelineItem[]
  counters: RunCounters
  lastCost: CostSnapshot | null
  liveSources: LiveSource[]
  /** Dernière référence connue de chaque type d'artefact (`artifact_created`). */
  latestArtifacts: Record<string, string>
}

const ms = (ts: string) => new Date(ts).getTime()

function elapsed(from: string | null, to: string | null): number | null {
  if (!from || !to) return null
  const value = ms(to) - ms(from)
  return Number.isFinite(value) && value >= 0 ? value : null
}

function nonNegativeCount(value: number | null | undefined): number {
  return typeof value === 'number' && value > 0 ? value : 0
}

/** Transforme la liste ordonnée des événements en état du run. */
export function deriveRunState(events: readonly WorkflowEvent[]): DerivedRunState {
  const steps: RunStep[] = []
  const openSteps = new Map<string, RunStep>()
  const interventions: HumanIntervention[] = []
  const counters: RunCounters = { sourcesDiscovered: 0, sourcesRejected: 0, documentsStored: 0, factsExtracted: 0, quotesRejected: 0, warnings: 0 }
  const sources = new Map<string, LiveSource>()
  const latestArtifacts: Record<string, string> = {}
  let lastCost: CostSnapshot | null = null
  let startedAt: string | null = null
  let endedAt: string | null = null
  let terminal: 'completed' | 'failed' | null = null

  const finishStep = (step: RunStep, event: WorkflowEvent, status: StepStatus) => {
    step.status = status
    step.endedAt = event.ts
    step.durationMs = readNumber(event, 'duration_ms') ?? elapsed(step.startedAt, event.ts)
    const llmCalls = readNumber(event, 'llm_calls')
    if (llmCalls !== undefined) step.llmCalls = llmCalls
    const cost = readNumber(event, 'cost_usd')
    if (cost !== undefined) step.costUsd = cost
    openSteps.delete(step.node)
  }

  for (const event of events) {
    if (startedAt === null) startedAt = event.ts
    if (event.artifact_ref) {
      const kind = event.artifact_ref.split(':')[0]
      if (event.type === 'artifact_created') latestArtifacts[kind] = event.artifact_ref
    }

    switch (event.type) {
      case 'run_started':
        startedAt = event.ts
        break
      case 'node_started': {
        const step: RunStep = {
          kind: 'auto',
          node: event.node,
          status: 'running',
          seq: event.seq,
          startedAt: event.ts,
          endedAt: null,
          durationMs: null,
          llmCalls: undefined,
          costUsd: undefined,
          source: 'events',
        }
        steps.push(step)
        openSteps.set(event.node, step)
        break
      }
      case 'node_completed':
      case 'node_failed': {
        let step = openSteps.get(event.node)
        if (!step) {
          // fin sans début reçu (flux pris en cours) : l'étape apparaît quand même, début inconnu
          step = { kind: 'auto', node: event.node, status: 'running', seq: event.seq, startedAt: null, endedAt: null, durationMs: null, llmCalls: undefined, costUsd: undefined, source: 'events' }
          steps.push(step)
        }
        finishStep(step, event, event.type === 'node_completed' ? 'completed' : 'failed')
        break
      }
      case 'source_discovered': {
        const sourceId = readString(event, 'source_id')
        const url = readString(event, 'url')
        const key = sourceId ?? url ?? `seq-${event.seq}`
        const previous = sources.get(key)
        sources.set(key, {
          key,
          sourceId,
          url: url ?? previous?.url,
          domain: readString(event, 'domain') ?? previous?.domain,
          displayName: readString(event, 'display_name') ?? previous?.displayName,
          sourceType: readString(event, 'source_type') ?? previous?.sourceType,
          discoveryMethod: readString(event, 'discovery_method') ?? previous?.discoveryMethod,
          status: readString(event, 'status') ?? previous?.status,
          officiality: readString(event, 'officiality') ?? previous?.officiality,
          relevance: readNumber(event, 'relevance') ?? previous?.relevance,
          reason: readString(event, 'reason') ?? previous?.reason,
          seq: previous?.seq ?? event.seq,
        })
        break
      }
      case 'document_stored':
        counters.documentsStored += 1
        break
      case 'facts_extracted':
        counters.factsExtracted += nonNegativeCount(readNumber(event, 'facts'))
        counters.quotesRejected += nonNegativeCount(readNumber(event, 'quotes_rejected'))
        break
      case 'warning':
        counters.warnings += 1
        break
      case 'cost_update':
        lastCost = {
          seq: event.seq,
          ts: event.ts,
          costUsd: readNumber(event, 'cost_usd'),
          llmCalls: readNumber(event, 'llm_calls'),
          inputTokens: readNumber(event, 'input_tokens'),
          outputTokens: readNumber(event, 'output_tokens'),
        }
        break
      case 'review_required':
        interventions.push({
          kind: 'human',
          id: readString(event, 'review_id') ?? `${event.node}#${event.seq}`,
          node: event.node,
          status: 'waiting',
          seq: event.seq,
          message: event.message,
          requestedAt: event.ts,
          resolvedAt: null,
          waitMs: null,
          decision: undefined,
          artifactRef: event.artifact_ref ?? null,
        })
        break
      case 'review_resolved': {
        const match = findOpenIntervention(interventions, event)
        if (match) {
          match.status = 'resolved'
          match.resolvedAt = event.ts
          match.waitMs = elapsed(match.requestedAt, event.ts)
          match.decision = readString(event, 'decision')
        }
        break
      }
      case 'run_completed':
      case 'run_failed':
        terminal = event.type === 'run_completed' ? 'completed' : 'failed'
        endedAt = event.ts
        break
      default:
        break
    }
  }

  const clock = events.length > 0 ? events[events.length - 1].ts : null

  // Étapes encore ouvertes : interrompues si le run est fini, sinon durée écoulée jusqu'à l'horloge du run.
  for (const step of openSteps.values()) {
    if (terminal) {
      step.status = 'interrupted'
      step.endedAt = endedAt
    }
    step.durationMs = elapsed(step.startedAt, terminal ? endedAt : clock)
  }
  for (const intervention of interventions) {
    if (intervention.status === 'waiting') intervention.waitMs = elapsed(intervention.requestedAt, terminal ? endedAt : clock)
  }

  const liveSources = [...sources.values()].sort((a, b) => a.seq - b.seq)
  counters.sourcesDiscovered = liveSources.length
  counters.sourcesRejected = liveSources.filter((source) => source.status === 'rejected').length

  const timeline: TimelineItem[] = [...steps, ...interventions].sort((a, b) => a.seq - b.seq)
  const waiting = interventions.some((intervention) => intervention.status === 'waiting')

  return {
    status: terminal ?? (events.length === 0 ? 'idle' : waiting ? 'waiting_human' : 'running'),
    startedAt,
    endedAt,
    clock,
    steps,
    interventions,
    timeline,
    counters,
    lastCost,
    liveSources,
    latestArtifacts,
  }
}

/**
 * Appariement review_required / review_resolved : par `data.review_id` s'il est présent des deux côtés ;
 * sinon la plus ancienne demande encore ouverte du même `node` (FIFO).
 */
function findOpenIntervention(interventions: HumanIntervention[], resolved: WorkflowEvent): HumanIntervention | undefined {
  const open = interventions.filter((intervention) => intervention.status === 'waiting')
  const reviewId = readString(resolved, 'review_id')
  if (reviewId) {
    const byId = open.find((intervention) => intervention.id === reviewId)
    if (byId) return byId
  }
  return open.find((intervention) => intervention.node === resolved.node)
}

const METRICS_STATUS: Record<RunMetrics['steps'][number]['status'], StepStatus> = {
  completed: 'completed',
  failed: 'failed',
  skipped: 'skipped',
  interrupted: 'interrupted',
}

/**
 * run-metrics fait foi pour les durées et les coûts : chaque étape présente dans `metrics.steps` reprend
 * sa durée, ses appels LLM, son coût et son statut. Les étapes absentes des métriques gardent les valeurs
 * des événements ; les étapes des métriques jamais vues dans les événements sont ajoutées à la fin.
 */
export function applyRunMetrics(state: DerivedRunState, metrics: RunMetrics | null | undefined): DerivedRunState {
  if (!metrics) return state
  const byNode = new Map(metrics.steps.map((step) => [step.node, step]))
  const seen = new Set<string>()
  const steps: RunStep[] = state.steps.map((step) => {
    const final = byNode.get(step.node)
    if (!final) return step
    seen.add(step.node)
    return {
      ...step,
      status: METRICS_STATUS[final.status],
      durationMs: final.duration_ms,
      llmCalls: final.llm_calls,
      costUsd: final.cost_usd,
      startedAt: final.started_at ?? step.startedAt,
      source: 'metrics',
    }
  })
  let nextSeq = Math.max(0, ...state.timeline.map((item) => item.seq)) + 1
  for (const final of metrics.steps) {
    if (seen.has(final.node)) continue
    steps.push({
      kind: 'auto',
      node: final.node,
      status: METRICS_STATUS[final.status],
      seq: nextSeq++,
      startedAt: final.started_at ?? null,
      endedAt: null,
      durationMs: final.duration_ms,
      llmCalls: final.llm_calls,
      costUsd: final.cost_usd,
      source: 'metrics',
    })
  }
  const timeline: TimelineItem[] = [...steps, ...state.interventions].sort((a, b) => a.seq - b.seq)
  return { ...state, steps, timeline }
}

/** Attente humaine totale selon run-metrics : somme des `steps[].human_wait_ms` (le total n'existe pas dans le schéma). */
export function metricsHumanWaitMs(metrics: RunMetrics): number {
  return metrics.steps.reduce((sum, step) => sum + (step.human_wait_ms ?? 0), 0)
}
