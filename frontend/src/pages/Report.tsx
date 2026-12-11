import { ArtifactPanel, Field, UpcomingNote } from '../components/ArtifactPanel'
import { PageHeader } from '../components/PageHeader'

const formatDuration = (ms: number) => `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`

export default function ReportPage() {
  return (
    <>
      <PageHeader title="Rapport" description="Qualité, couverture, contenus à valider, temps et coût de la génération." />
      <div className="grid gap-5 xl:grid-cols-2">
        <ArtifactPanel kind="qa_report">
          {(qa) => (
            <dl className="grid gap-4 sm:grid-cols-3">
              <Field label="Statut">{qa.overall_status}</Field>
              <Field label="Score">{qa.readiness_score ?? '—'}</Field>
              <Field label="Contrôles">{qa.checks.length}</Field>
            </dl>
          )}
        </ArtifactPanel>
        <ArtifactPanel kind="run_metrics">
          {(metrics) => (
            <dl className="grid gap-4 sm:grid-cols-3">
              <Field label="Durée">{formatDuration(metrics.totals.duration_ms)}</Field>
              <Field label="Appels LLM">{metrics.totals.llm_calls}</Field>
              <Field label="Coût">
                {metrics.totals.cost_usd === null ? 'inconnu' : `${metrics.totals.cost_usd.toFixed(2)} $`}
              </Field>
            </dl>
          )}
        </ArtifactPanel>
      </div>
      <UpcomingNote>Score expliqué, couverture, contenus générés à valider, actions manuelles, temps et coût par étape : à venir dans P10.</UpcomingNote>
    </>
  )
}
