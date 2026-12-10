/**
 * Chiffres « temps et coût » d'un run (fonctions pures) : provisoires d'après les événements,
 * finaux dès que run-metrics existe. Partagés par CostTimeCard et le résumé compact (tablette).
 */
import type { RunMetrics } from '../../types/generated'
import { metricsHumanWaitMs, type DerivedRunState } from './derive'

export interface RunFigures {
  durationMs: number | null | undefined
  machineMs: number | null | undefined
  humanWaitMs: number | null | undefined
  /** Validations encore en attente (en direct) : leur attente n'est pas encore mesurable. */
  waitingCount: number
  interventions: number | null | undefined
  llmCalls: number | null | undefined
  inputTokens: number | null | undefined
  outputTokens: number | null | undefined
  costUsd: number | null | undefined
  breakdown: Record<string, number | undefined> | undefined
  pricingRef: string | undefined
}

function sum(values: Array<number | null>): number | null {
  return values.some((value) => value === null) ? null : values.reduce<number>((total, value) => total + (value ?? 0), 0)
}

export function liveFigures(run: DerivedRunState): RunFigures {
  const durationMs = run.startedAt && run.clock ? new Date(run.clock).getTime() - new Date(run.startedAt).getTime() : null
  // seules les attentes terminées sont comptées : pendant l'attente, aucun événement ne fait avancer l'horloge du run
  const resolved = run.interventions.filter((intervention) => intervention.status === 'resolved')
  const humanWaitMs = sum(resolved.map((intervention) => intervention.waitMs))
  return {
    durationMs,
    machineMs: durationMs !== null && humanWaitMs !== null ? Math.max(durationMs - humanWaitMs, 0) : null,
    humanWaitMs,
    waitingCount: run.interventions.length - resolved.length,
    interventions: run.interventions.length,
    llmCalls: run.lastCost?.llmCalls,
    inputTokens: run.lastCost?.inputTokens,
    outputTokens: run.lastCost?.outputTokens,
    // aucun cost_update reçu : information absente (« non communiqué ») ; coût null : « non calculé »
    costUsd: run.lastCost ? run.lastCost.costUsd : undefined,
    breakdown: undefined,
    pricingRef: undefined,
  }
}

export function finalFigures(metrics: RunMetrics): RunFigures {
  const totals = metrics.totals
  return {
    durationMs: totals.duration_ms,
    machineMs: totals.machine_duration_ms,
    humanWaitMs: metricsHumanWaitMs(metrics),
    waitingCount: 0,
    interventions: totals.human_interventions,
    llmCalls: totals.llm_calls,
    inputTokens: totals.input_tokens,
    outputTokens: totals.output_tokens,
    costUsd: totals.cost_usd,
    breakdown: totals.cost_breakdown ?? {},
    pricingRef: metrics.pricing_ref,
  }
}

/** Chiffres à afficher : run-metrics fait foi dès qu'il existe. */
export function runFigures(run: DerivedRunState, metrics: RunMetrics | null | undefined): RunFigures {
  return metrics ? finalFigures(metrics) : liveFigures(run)
}
