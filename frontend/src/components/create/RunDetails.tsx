import { endpoints } from '../../api/endpoints'
import { useArtifactRef } from '../../api/hooks'
import { useDataSource } from '../../data/DataSourceContext'
import { useRecordedRun } from '../../data/recordedRun'
import { useRunContext } from '../../data/runContext'
import { syncCounts } from '../../features/create/finalSummary'
import type { AppBlueprint, GoodbarberSyncPlan, QaReport, RunMetrics, SourceRegistry } from '../../types/generated'
import { ReviewList } from './ReviewPanel'
import { useReviewItems } from './useReviewItems'

const usd = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD' })

export function RunDetails({ refs, blueprint, openReviews, sectionCount, captureCount }: {
  refs: Record<string, string>; blueprint?: AppBlueprint | null; openReviews?: string[]; sectionCount?: number; captureCount?: number
}) {
  const { projectId } = useRunContext()
  const { source } = useDataSource()
  const recording = useRecordedRun()
  const qa = useArtifactRef<QaReport>(refs.qa_report)
  const registry = useArtifactRef<SourceRegistry>(refs.source_registry)
  const plan = useArtifactRef<GoodbarberSyncPlan>(refs.goodbarber_sync_plan)
  const totals = useArtifactRef<RunMetrics>(refs.run_metrics).data?.totals
  const sync = syncCounts(plan.data)
  // suggestions (non bloquantes) : hors de l'affichage principal, dans les détails repliés
  const suggestions = useReviewItems(refs, blueprint, openReviews).filter(item => item.group === 'suggestions')
  const shots = plan.data?.preview?.screenshot_paths
  const captions: string[] = []
  function count(n: number | undefined, singular: string, plural: string) {
    if (n != null) captions.push(`${n.toLocaleString('fr-FR')} ${n === 1 ? singular : plural}`)
  }
  count(registry.data?.coverage?.qualified, 'source qualifiée', 'sources qualifiées')
  count(qa.data?.coverage_summary?.facts ?? recording?.factCount, 'information', 'informations')
  if (sync) count(sync.created, 'rubrique créée', 'rubriques créées')
  else count(sectionCount, 'rubrique conçue', 'rubriques conçues')
  count(plan.data?.operations?.length, 'opération', 'opérations')
  if (typeof totals?.duration_ms === 'number') {
    const seconds = Math.round(totals.duration_ms / 1000)
    captions.push(`${Math.floor(seconds / 60)} min ${seconds % 60} s`)
  }

  const details: [string, string | number][] = []
  if (sync) {
    if (sectionCount != null) details.push(['Rubriques conçues', sectionCount])
    details.push(['Opérations vérifiées', sync.verified], ['Opérations en échec', sync.failed], ['Opérations ignorées', sync.skipped])
    if (sync.executed) details.push(['En attente de vérification', sync.executed])
  }
  if (totals?.cost_usd != null) details.push(['Coût total', usd.format(totals.cost_usd)])
  const costs = Object.entries(totals?.cost_breakdown ?? {}).filter((entry): entry is [string, number] => typeof entry[1] === 'number')
  const ai = costs.filter(([key]) => key.startsWith('llm:'))
  if (ai.length) details.push(['Coût IA', usd.format(ai.reduce((sum, [, cost]) => sum + cost, 0))])
  for (const [provider, cost] of costs) {
    if (!provider.startsWith('llm:')) details.push([provider, usd.format(cost)])
  }
  const captures = shots?.length ?? captureCount
  if (captures != null) details.push(['Captures de l’aperçu', captures])

  if (!captions.length && !details.length && !suggestions.length) return null
  return <section className="gb-run-details" aria-label="Résumé de la génération">
    {captions.length > 0 && <p>{captions.join(' · ')}</p>}
    {(details.length > 0 || suggestions.length > 0) && <details>
      <summary>Détails de la génération</summary>
      {details.length > 0 && <dl>{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
      {suggestions.length > 0 && <section className="gb-run-suggestions" aria-label="Améliorations suggérées" data-group="suggestions">
        <h3>Améliorations suggérées</h3>
        <ReviewList rows={suggestions} />
      </section>}
      {source === 'api' && projectId && plan.parsed && shots?.map((_, index) =>
        <a key={index} href={endpoints.syncPlanScreenshot(projectId, plan.parsed!.version, index)} target="_blank" rel="noreferrer">Ouvrir la capture {index + 1}</a>)}
    </details>}
  </section>
}
