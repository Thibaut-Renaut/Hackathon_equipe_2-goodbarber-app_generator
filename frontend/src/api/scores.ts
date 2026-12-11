/**
 * Scores QA d'un run (ADR-090) : Application Readiness Score + 5 sous-scores par axe.
 * Mode API : `GET /api/runs/{run_id}/scores` (vue compacte servie par le backend, `services/qa_rules.scores_view`).
 * Mode Exemples : la même vue, construite à partir de la fixture `qa-report` (scoresFromReport).
 * La requête n'est lancée qu'une fois le `qa_report` annoncé par le flux du run (`artifact_created`).
 */
import { useQuery } from '@tanstack/react-query'
import { useDataSource } from '../data/DataSourceContext'
import { fixtures } from '../fixtures'
import type { QaReport } from '../types/generated'
import { apiGet, shouldRetry } from './client'
import { endpoints } from './endpoints'

export type AxisId = QaReport['axis_scores'][number]['axis_id']
type Check = QaReport['checks'][number]

export interface ScoreCheck {
  check_id: string
  status: Check['status']
  severity: Check['severity']
  message: string
  related_refs: string[]
}

export interface AxisScore {
  axis_id: AxisId
  label: string
  score: number | null
  checks_run: number
  checks_passed: number
  check_ids: string[]
  checks: ScoreCheck[]
}

export interface RunScores {
  run_id: string
  project_id: string
  run_status: string
  available: boolean
  qa_report_ref: string | null
  readiness_score?: number | null
  overall_status?: QaReport['overall_status']
  axes?: AxisScore[]
  other_checks?: ScoreCheck[]
  blocking_issues?: string[]
  recommended_actions?: string[]
  created_at?: string
}

/** Libellés affichés (la page /generate est en anglais ; le backend donne les libellés français). */
export const AXIS_LABELS: Record<AxisId, string> = {
  visual_identity: 'Identité visuelle',
  section_structure: 'Structure des rubriques',
  content_quality: 'Qualité des contenus',
  information_reliability: 'Fiabilité des informations',
  navigation: 'Navigation',
}

function brief(check: Check): ScoreCheck {
  return { check_id: check.check_id, status: check.status, severity: check.severity, message: check.message, related_refs: check.related_refs ?? [] }
}

/** Même vue que `scores_view` côté backend, à partir d'un qa-report complet. */
export function scoresFromReport(report: QaReport, runId: string, projectId: string, ref: string | null): RunScores {
  const byId = new Map(report.checks.map((check) => [check.check_id, check]))
  const axes = report.axis_scores ?? []
  const inAxes = new Set(axes.flatMap((axis) => axis.check_ids))
  return {
    run_id: runId,
    project_id: projectId,
    run_status: 'completed',
    available: true,
    qa_report_ref: ref,
    readiness_score: report.readiness_score ?? null,
    overall_status: report.overall_status,
    axes: axes.map((axis) => ({
      ...axis,
      checks: axis.check_ids.flatMap((id) => {
        const check = byId.get(id)
        return check ? [brief(check)] : []
      }),
    })),
    other_checks: report.checks.filter((check) => !inAxes.has(check.check_id)).map(brief),
    blocking_issues: report.blocking_issues,
    recommended_actions: report.recommended_actions,
    created_at: report.created_at,
  }
}

/** Scores d'un run, une fois le rapport QA annoncé (`qaReportRef`) ; `null` tant qu'ils ne sont pas disponibles. */
export function useRunScores(runId: string | null, qaReportRef: string | null) {
  const { source } = useDataSource()
  return useQuery({
    queryKey: ['run-scores', source, runId, qaReportRef],
    queryFn: ({ signal }) =>
      source === 'fixtures'
        ? Promise.resolve(scoresFromReport(fixtures.qaReport, runId ?? fixtures.qaReport.run_id, fixtures.qaReport.project_id, qaReportRef))
        : apiGet<RunScores>(endpoints.runScores(runId!), { signal }),
    select: (scores) => (scores.available ? scores : null),
    // mode Exemples : pas toujours de run dans l'adresse ; la fixture suffit dès que le rapport est annoncé
    enabled: Boolean(qaReportRef && (source === 'fixtures' || runId)),
    retry: shouldRetry,
    staleTime: Infinity,
  })
}
