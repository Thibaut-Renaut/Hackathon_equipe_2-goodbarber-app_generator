import { endpoints } from '../../api/endpoints'
import { useArtifactRef } from '../../api/hooks'
import { useDataSource } from '../../data/DataSourceContext'
import { useRecordedRun } from '../../data/recordedRun'
import { useRunContext } from '../../data/runContext'
import { syncCounts } from '../../features/create/finalSummary'
import type { AppBlueprint, GoodbarberSyncPlan, QaReport, RunMetrics, SourceRegistry } from '../../types/generated'
import { ReviewList } from './ReviewPanel'
import { useReviewItems } from './useReviewItems'
import { COPY, formatUsd } from '../../features/create/copy'

const TEXT = COPY.final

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
  function count(n: number | undefined, text: (count: number) => string) {
    if (n != null) captions.push(text(n))
  }
  count(registry.data?.coverage?.qualified, TEXT.captions.qualifiedSources)
  count(qa.data?.coverage_summary?.facts ?? recording?.factCount, TEXT.captions.facts)
  if (sync) count(sync.created, TEXT.captions.sectionsCreated)
  else count(sectionCount, TEXT.captions.sectionsDesigned)
  count(plan.data?.operations?.length, TEXT.captions.operations)
  if (typeof totals?.duration_ms === 'number') {
    const seconds = Math.round(totals.duration_ms / 1000)
    captions.push(TEXT.captions.duration(Math.floor(seconds / 60), seconds % 60))
  }

  const details: [string, string | number][] = []
  if (sync) {
    if (sectionCount != null) details.push([TEXT.detailRows.sectionsDesigned, sectionCount])
    details.push([TEXT.detailRows.verified, sync.verified], [TEXT.detailRows.failed, sync.failed], [TEXT.detailRows.skipped, sync.skipped])
    if (sync.executed) details.push([TEXT.detailRows.pendingCheck, sync.executed])
  }
  if (totals?.cost_usd != null) details.push([TEXT.detailRows.totalCost, formatUsd(totals.cost_usd)])
  const costs = Object.entries(totals?.cost_breakdown ?? {}).filter((entry): entry is [string, number] => typeof entry[1] === 'number')
  const ai = costs.filter(([key]) => key.startsWith('llm:'))
  if (ai.length) details.push([TEXT.detailRows.aiCost, formatUsd(ai.reduce((sum, [, cost]) => sum + cost, 0))])
  for (const [provider, cost] of costs) {
    if (!provider.startsWith('llm:')) details.push([provider, formatUsd(cost)])
  }
  const captures = shots?.length ?? captureCount
  if (captures != null) details.push([TEXT.detailRows.captures, captures])

  if (!captions.length && !details.length && !suggestions.length) return null
  return <section className="gb-run-details" aria-label="Résumé de la génération">
    {captions.length > 0 && <p>{captions.join(' · ')}</p>}
    {(details.length > 0 || suggestions.length > 0) && <details>
      <summary>{TEXT.details}</summary>
      {details.length > 0 && <dl>{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
      {suggestions.length > 0 && <section className="gb-run-suggestions" aria-label="Améliorations suggérées" data-group="suggestions">
        <h3>{TEXT.suggestions}</h3>
        <ReviewList rows={suggestions} />
      </section>}
      {source === 'api' && projectId && plan.parsed && shots?.map((_, index) =>
        <a key={index} href={endpoints.syncPlanScreenshot(projectId, plan.parsed!.version, index)} target="_blank" rel="noreferrer">{TEXT.openCapture(index + 1)}</a>)}
    </details>}
  </section>
}
