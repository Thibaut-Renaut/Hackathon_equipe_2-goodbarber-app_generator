import { describe, expect, it } from 'vitest'
import { applyRunMetrics, deriveRunState, metricsHumanWaitMs, type HumanIntervention, type RunStep } from '../features/run/derive'
import { formatDuration, formatUsd } from '../features/run/format'
import { fixtures } from '../fixtures'
import { DEMO_RUN_SCENARIO } from '../fixtures/scenarios/demoRun'
import type { WorkflowEvent } from '../types/generated'

const run = deriveRunState(DEMO_RUN_SCENARIO)
const step = (node: string) => run.steps.find((s) => s.node === node) as RunStep

function ev(seq: number, type: WorkflowEvent['type'], node: string, time: string, data?: WorkflowEvent['data']): WorkflowEvent {
  return { schema_version: '2.0.0', run_id: 'run_t', seq, ts: `2026-12-10T${time}Z`, type, node, message: type, data }
}

describe('deriveRunState sur le scénario d’exemple', () => {
  it('étapes dans l’ordre d’exécution, avec statut et durées', () => {
    expect(run.steps.map((s) => s.node)).toEqual([
      'intake',
      'source_discovery',
      'crawl_plan',
      'crawl',
      'brand_extraction',
      'semantic_extraction',
      'business_dna',
      'mobile_strategy',
      'app_architect',
      'sync_planner',
      'goodbarber_sync',
      'qa',
      'report',
    ])
    expect(run.steps.every((s) => s.status === 'completed')).toBe(true)
    expect(step('crawl')).toMatchObject({ startedAt: '2026-12-10T09:02:00Z', endedAt: '2026-12-10T09:02:40Z', durationMs: 40_000, llmCalls: 0, costUsd: 0.02 })
    expect(step('semantic_extraction')).toMatchObject({ durationMs: 60_000, llmCalls: 12, costUsd: undefined })
    expect(step('app_architect').costUsd).toBeNull()
    expect(run.status).toBe('completed')
    expect(run.startedAt).toBe('2026-12-10T09:00:00Z')
    expect(run.endedAt).toBe('2026-12-10T09:06:30Z')
  })

  it('intervention humaine appariée par review_id, avec sa durée d’attente', () => {
    expect(run.interventions).toHaveLength(1)
    expect(run.interventions[0]).toMatchObject({ id: 'rev_sync1', node: 'sync_approval', status: 'resolved', waitMs: 60_000, decision: 'approved' })
    // la frise place l'intervention entre sync_planner et goodbarber_sync
    const order = run.timeline.map((item) => (item.kind === 'human' ? 'HUMAIN' : item.node))
    expect(order.slice(order.indexOf('sync_planner'), order.indexOf('goodbarber_sync') + 1)).toEqual(['sync_planner', 'HUMAIN', 'goodbarber_sync'])
  })

  it('compteurs : sources, documents, faits, avertissements', () => {
    expect(run.counters).toEqual({ sourcesDiscovered: 3, sourcesRejected: 1, documentsStored: 3, factsExtracted: 16, quotesRejected: 1, warnings: 2 })
    expect(run.liveSources.find((s) => s.status === 'rejected')).toMatchObject({ sourceId: 'src_homonym', reason: "Homonyme situé à Paris, sans lien avec l'entité" })
  })

  it('dernier coût connu : null = non calculé', () => {
    expect(run.lastCost).toMatchObject({ costUsd: null, llmCalls: 20, inputTokens: 60_000, outputTokens: 15_000 })
    expect(formatUsd(run.lastCost?.costUsd)).toBe('non calculé')
    expect(formatUsd(undefined)).toBe('non communiqué')
  })

  it('dernière référence de chaque artefact', () => {
    expect(run.latestArtifacts).toMatchObject({ source_registry: 'source_registry:v1', run_metrics: 'run_metrics:v1' })
  })

  it('en direct : étape en cours et attente humaine mesurées jusqu’au dernier événement', () => {
    const cut = DEMO_RUN_SCENARIO.findIndex((e) => e.type === 'review_required')
    const live = deriveRunState(DEMO_RUN_SCENARIO.slice(0, cut + 1))
    expect(live.status).toBe('waiting_human')
    expect(live.interventions[0]).toMatchObject({ status: 'waiting', waitMs: 0 })
    const mid = deriveRunState(DEMO_RUN_SCENARIO.filter((e) => e.ts <= '2026-12-10T09:02:31Z'))
    expect(mid.steps.at(-1)).toMatchObject({ node: 'crawl', status: 'running', durationMs: 31_000 })
  })
})

describe('deriveRunState : cas limites', () => {
  it('sans review_id : appariement par node, en FIFO', () => {
    const state = deriveRunState([
      ev(1, 'review_required', 'review_dna', '09:00:00'),
      ev(2, 'review_required', 'sync_approval', '09:00:10'),
      ev(3, 'review_required', 'review_dna', '09:00:20'),
      ev(4, 'review_resolved', 'review_dna', '09:00:30'),
      ev(5, 'review_resolved', 'sync_approval', '09:00:50'),
    ])
    const [dna1, sync, dna2] = state.interventions as HumanIntervention[]
    expect(dna1).toMatchObject({ status: 'resolved', waitMs: 30_000 })
    expect(sync).toMatchObject({ status: 'resolved', waitMs: 40_000 })
    expect(dna2).toMatchObject({ status: 'waiting', waitMs: 30_000 })
  })

  it('review_id prioritaire sur l’ordre FIFO', () => {
    const state = deriveRunState([
      ev(1, 'review_required', 'sync_approval', '09:00:00', { review_id: 'rev_a' }),
      ev(2, 'review_required', 'sync_approval', '09:00:10', { review_id: 'rev_b' }),
      ev(3, 'review_resolved', 'sync_approval', '09:00:20', { review_id: 'rev_b' }),
    ])
    expect(state.interventions.map((i) => i.status)).toEqual(['waiting', 'resolved'])
  })

  it('run_failed : étape en cours interrompue, étape échouée signalée', () => {
    const state = deriveRunState([
      ev(1, 'run_started', 'intake', '09:00:00'),
      ev(2, 'node_started', 'crawl', '09:00:00'),
      ev(3, 'node_started', 'brand_extraction', '09:00:05'),
      ev(4, 'node_failed', 'crawl', '09:00:20'),
      ev(5, 'run_failed', 'crawl', '09:00:30'),
    ])
    expect(state.status).toBe('failed')
    expect(state.steps.map((s) => [s.node, s.status, s.durationMs])).toEqual([
      ['crawl', 'failed', 20_000],
      ['brand_extraction', 'interrupted', 25_000],
    ])
  })

  it('aucun événement : run inactif', () => {
    expect(deriveRunState([])).toMatchObject({ status: 'idle', timeline: [], lastCost: null })
  })
})

describe('applyRunMetrics (run-metrics fait foi)', () => {
  const final = applyRunMetrics(run, fixtures.runMetrics)

  it('reprend durées, appels LLM et coûts des étapes présentes dans run-metrics', () => {
    expect(final.steps.find((s) => s.node === 'crawl')).toMatchObject({ durationMs: 40_000, costUsd: 0.02, source: 'metrics' })
    expect(final.steps.find((s) => s.node === 'semantic_extraction')).toMatchObject({ llmCalls: 12, costUsd: null, source: 'metrics' })
    expect(final.steps.find((s) => s.node === 'business_dna')?.source).toBe('events')
    expect(final.interventions).toEqual(run.interventions)
  })

  it('ajoute à la fin une étape connue seulement de run-metrics', () => {
    const extra = applyRunMetrics(deriveRunState([]), fixtures.runMetrics)
    expect(extra.timeline.map((item) => (item.kind === 'auto' ? item.node : 'h'))).toEqual(['crawl', 'semantic_extraction'])
  })

  it('attente humaine totale = somme des steps[].human_wait_ms', () => {
    expect(metricsHumanWaitMs(fixtures.runMetrics)).toBe(0)
    expect(formatDuration(fixtures.runMetrics.totals.duration_ms)).toBe('6 min 30 s')
  })

  it('sans métriques : état inchangé', () => {
    expect(applyRunMetrics(run, undefined)).toBe(run)
  })
})
