import { createContext, use } from 'react'
import type { WorkflowEvent } from '../types/generated'
import type { RunScores } from '../api/scores'

export type RecordedScores = Pick<RunScores, 'available' | 'readiness_score'> & {
  axes?: Pick<NonNullable<RunScores['axes']>[number], 'axis_id' | 'label' | 'score' | 'check_ids'>[]
}
export interface RecordedRun {
  run: { run_id: string; project_id: string; status: string }
  events: WorkflowEvent[]
  /** Only the fields consumed by /generate, keyed by the exact artifact version. */
  artifacts: Record<string, unknown>
  scores: RecordedScores
  factCount?: number
  websiteAccessibilityStatement?: { value: string; sourceDomain: string }
}

export const RecordedRunContext = createContext<RecordedRun | null>(null)
export const useRecordedRun = () => use(RecordedRunContext)

export async function loadRecordedRun(incomplete: boolean): Promise<RecordedRun> {
  const { default: data } = incomplete && import.meta.env.DEV
    ? await import('./corsica-ferries-incomplete.json')
    : await import('./corsica-ferries-final.json')
  // JSON imports widen literal enum values. The shared fields are stored once per recording.
  return {
    ...data,
    scores: data.scores as RecordedScores,
    events: data.events.map(event => ({ ...event, run_id: data.run.run_id, schema_version: data.schema_version })) as WorkflowEvent[],
  }
}
