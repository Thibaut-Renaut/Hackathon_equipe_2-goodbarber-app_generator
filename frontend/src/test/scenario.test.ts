import { describe, expect, it } from 'vitest'
import { fixtures } from '../fixtures'
import { DEMO_RUN_SCENARIO } from '../fixtures/scenarios/demoRun'

/**
 * Contraintes de schemas/workflow-event.schema.json que le type TypeScript n'exprime pas
 * (le scénario est aussi vérifié par `satisfies WorkflowEvent`).
 */
const ARTIFACT_REF =
  /^(project_intake|source_registry|crawl_report|asset_inventory|extraction_batch|business_dna|competitive_intelligence|mobile_strategy|brand_design|content_package|final_decision_package|app_blueprint|goodbarber_capabilities|goodbarber_sync_plan|qa_report|run_metrics):v[0-9]+$/
const RUN_ID = /^run_[A-Za-z0-9_-]+$/
const KEYS = new Set(['schema_version', 'run_id', 'seq', 'ts', 'type', 'node', 'message', 'artifact_ref', 'data'])

describe('scénario d’exemple (demoRun)', () => {
  it('respecte le schéma workflow-event', () => {
    for (const event of DEMO_RUN_SCENARIO) {
      expect(Object.keys(event).every((key) => KEYS.has(key)), `clé inconnue, seq ${event.seq}`).toBe(true)
      expect(event.schema_version).toBe('2.0.0')
      expect(event.run_id).toMatch(RUN_ID)
      expect(event.message.length).toBeLessThanOrEqual(500)
      expect(Number.isNaN(Date.parse(event.ts))).toBe(false)
      if (event.artifact_ref !== null && event.artifact_ref !== undefined) expect(event.artifact_ref).toMatch(ARTIFACT_REF)
      for (const value of Object.values(event.data ?? {})) {
        expect(['string', 'number', 'boolean'].includes(typeof value) || value === null, `data non plat, seq ${event.seq}`).toBe(true)
      }
    }
  })

  it('seq contigus à partir de 1, horodatages croissants, même run que les fixtures', () => {
    expect(DEMO_RUN_SCENARIO.map((e) => e.seq)).toEqual(DEMO_RUN_SCENARIO.map((_, i) => i + 1))
    for (let i = 1; i < DEMO_RUN_SCENARIO.length; i += 1) expect(DEMO_RUN_SCENARIO[i].ts >= DEMO_RUN_SCENARIO[i - 1].ts).toBe(true)
    expect(new Set(DEMO_RUN_SCENARIO.map((e) => e.run_id))).toEqual(new Set([fixtures.runMetrics.run_id]))
  })

  it('raconte un run complet : du démarrage à la fin, avec avertissement, rejet et validation humaine', () => {
    const types = DEMO_RUN_SCENARIO.map((e) => e.type)
    expect(types[0]).toBe('run_started')
    expect(types.at(-1)).toBe('run_completed')
    for (const type of [
      'source_discovered',
      'document_stored',
      'facts_extracted',
      'decision_explained',
      'review_required',
      'review_resolved',
      'sync_operation',
      'preview_updated',
      'cost_update',
      'warning',
    ] as const) {
      expect(types, type).toContain(type)
    }
    expect(DEMO_RUN_SCENARIO.some((e) => e.type === 'source_discovered' && e.data?.status === 'rejected')).toBe(true)
    expect(DEMO_RUN_SCENARIO[0].message).toMatch(/fictive/)
  })

  it('concorde avec la fixture run-metrics (début, fin)', () => {
    expect(DEMO_RUN_SCENARIO[0].ts).toBe(fixtures.runMetrics.started_at)
    expect(DEMO_RUN_SCENARIO.at(-1)?.ts).toBe(fixtures.runMetrics.finished_at)
  })
})
