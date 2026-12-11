import { useSearchParams } from 'react-router-dom'
import { fixtures } from '../fixtures'
import { useRecordedRun } from './recordedRun'
import { useDataSource } from './DataSourceContext'

export interface RunContext {
  projectId: string | null
  runId: string | null
}

/**
 * Projet et run affichés.
 * - Exemples : identifiants portés par les fixtures (jamais écrits en dur ici).
 * - API : paramètres d'URL `?project=prj_…&run=run_…` en attendant les routes paramétrées
 *   (`/runs/:id`, P11) — provisoire.
 */
export function useRunContext(): RunContext {
  const { source } = useDataSource()
  const [params] = useSearchParams()
  const recording = useRecordedRun()
  if (recording) return { projectId: recording.run.project_id, runId: recording.run.run_id }
  if (source === 'fixtures') {
    return { projectId: fixtures.projectIntake.project_id, runId: fixtures.workflowEvent.run_id }
  }
  return { projectId: params.get('project'), runId: params.get('run') }
}
