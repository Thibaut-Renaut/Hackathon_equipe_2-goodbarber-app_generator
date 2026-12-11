import { endpoints } from '../../api/endpoints'
import { useArtifactRef } from '../../api/hooks'
import { useDataSource } from '../../data/DataSourceContext'
import { useRecordedRun } from '../../data/recordedRun'
import { useRunContext } from '../../data/runContext'
import { syncCounts } from '../../features/create/finalSummary'
import type { AppBlueprint, GoodbarberSyncPlan, QaReport, RunMetrics, SourceRegistry } from '../../types/generated'
import { ReviewList } from './ReviewPanel'
import { useReviewItems } from './useReviewItems'

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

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
    if (n != null) captions.push(`${n.toLocaleString('en-US')} ${n === 1 ? singular : plural}`)
  }
  count(registry.data?.coverage?.qualified, 'qualified source', 'qualified sources')
  count(qa.data?.coverage_summary?.facts ?? recording?.factCount, 'fact', 'facts')
  if (sync) count(sync.created, 'section created', 'sections created')
  else count(sectionCount, 'section designed', 'sections designed')
  count(plan.data?.operations?.length, 'operation', 'operations')
  if (typeof totals?.duration_ms === 'number') {
    const seconds = Math.round(totals.duration_ms / 1000)
    captions.push(`${Math.floor(seconds / 60)} min ${seconds % 60} s`)
  }

  const details: [string, string | number][] = []
  if (sync) {
    if (sectionCount != null) details.push(['Sections designed', sectionCount])
    details.push(['Operations verified', sync.verified], ['Operations failed', sync.failed], ['Operations skipped', sync.skipped])
    if (sync.executed) details.push(['Awaiting verification', sync.executed])
  }
  if (totals?.cost_usd != null) details.push(['Total cost', usd.format(totals.cost_usd)])
  const costs = Object.entries(totals?.cost_breakdown ?? {}).filter((entry): entry is [string, number] => typeof entry[1] === 'number')
  const ai = costs.filter(([key]) => key.startsWith('llm:'))
  if (ai.length) details.push(['AI cost', usd.format(ai.reduce((sum, [, cost]) => sum + cost, 0))])
  for (const [provider, cost] of costs) {
    if (!provider.startsWith('llm:')) details.push([provider, usd.format(cost)])
  }
  const captures = shots?.length ?? captureCount
  if (captures != null) details.push(['Preview captures', captures])

  if (!captions.length && !details.length && !suggestions.length) return null
  return <section className="gb-run-details" aria-label="Run summary">
    {captions.length > 0 && <p>{captions.join(' · ')}</p>}
    {(details.length > 0 || suggestions.length > 0) && <details>
      <summary>Run details</summary>
      {details.length > 0 && <dl>{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
      {suggestions.length > 0 && <section className="gb-run-suggestions" aria-label="Suggested improvements" data-group="suggestions">
        <h3>Suggested improvements</h3>
        <ReviewList rows={suggestions} />
      </section>}
      {source === 'api' && projectId && plan.parsed && shots?.map((_, index) =>
        <a key={index} href={endpoints.syncPlanScreenshot(projectId, plan.parsed!.version, index)} target="_blank" rel="noreferrer">Open capture {index + 1}</a>)}
    </details>}
  </section>
}
