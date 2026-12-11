import { m, useReducedMotion } from 'motion/react'
import { useArtifactRef } from '../../api/hooks'
import { endpoints } from '../../api/endpoints'
import { AXIS_LABELS, useRunScores } from '../../api/scores'
import { useDataSource } from '../../data/DataSourceContext'
import { useRecordedRun } from '../../data/recordedRun'
import { useRunContext } from '../../data/runContext'
import { reviewItems, syncCounts, type ReviewItem } from '../../features/create/finalSummary'
import type { AppBlueprint, BrandDesign, BusinessDna, ContentPackage, FinalDecisionPackage, GoodbarberSyncPlan, QaReport, RunMetrics, SourceRegistry } from '../../types/generated'
import { OriginBadge } from '../OriginBadge'

interface Props {
  refs: Record<string, string>
  blueprint: AppBlueprint | null
  captureCount?: number
  immediate?: boolean
  openReviews?: string[]
}

export function ScoresPanel({ refs, blueprint, captureCount, openReviews, immediate }: Props) {
  const { runId, projectId } = useRunContext()
  const { source } = useDataSource()
  const recording = useRecordedRun()
  const reduced = useReducedMotion()
  const qa = useArtifactRef<QaReport>(refs.qa_report)
  const scoreQuery = useRunScores(runId, recording ? null : refs.qa_report)
  const scores = recording?.scores ?? scoreQuery.data
  const readiness = scores?.readiness_score ?? qa.data?.readiness_score
  const axes = scores?.axes ?? qa.data?.axis_scores ?? []
  const plan = useArtifactRef<GoodbarberSyncPlan>(refs.goodbarber_sync_plan)
  const brand = useArtifactRef<BrandDesign>(refs.brand_design)
  const registry = useArtifactRef<SourceRegistry>(refs.source_registry)
  const decisions = useArtifactRef<FinalDecisionPackage>(refs.final_decision_package)
  const dna = useArtifactRef<BusinessDna>(refs.business_dna)
  const content = useArtifactRef<ContentPackage>(refs.content_package)
  const totals = useArtifactRef<RunMetrics>(refs.run_metrics).data?.totals
  const items = reviewItems({ qa: qa.data, blueprint, plan: plan.data, decisions: decisions.data, dna: dna.data, content: content.data, openReviews })
  const contrast = brand.data?.mobile_theme?.contrast_checks ?? []
  const sync = syncCounts(plan.data)
  const shots = plan.data?.preview?.screenshot_paths
  const facts = qa.data?.coverage_summary?.facts ?? recording?.factCount
  const stats: [string, string | number][] = []
  function metric(label: string, value: string | number | undefined) {
    if (value !== undefined) stats.push([label, value])
  }
  metric('Qualified sources', registry.data?.coverage?.qualified)
  metric('Facts', facts?.toLocaleString('en-US'))
  metric('Sections designed', blueprint?.sections?.length)
  if (sync) {
    metric('Sections created and verified', sync.created)
    metric('Operations verified', sync.verified)
    if (sync.executed) metric('Executed, awaiting verification', sync.executed)
    metric('Operations failed', sync.failed)
    metric('Operations skipped', sync.skipped)
  }
  if (typeof totals?.duration_ms === 'number') {
    const seconds = Math.round(totals.duration_ms / 1000)
    metric('Elapsed time', `${Math.floor(seconds / 60)} min ${seconds % 60} s`)
  }
  if (totals) {
    metric('Total cost', totals.cost_usd == null ? 'Not available' : `$${totals.cost_usd} USD`)
    for (const [provider, cost] of Object.entries(totals.cost_breakdown ?? {})) {
      if (typeof cost === 'number') metric(provider, `$${cost} USD`)
    }
  }
  metric('Preview captures', shots?.length ?? captureCount)

  return (
    <m.section className="gb-scores" aria-label="App readiness" data-testid="scores-panel" tabIndex={0}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: immediate || reduced ? 0 : 0.25, delay: immediate || reduced ? 0 : 0.5 }}>
      <div className="gb-score-pair">
        <div>
          <h2>App readiness</h2>
          <p className="gb-score-value" data-testid="readiness-score">
            {readiness == null ? <small>{qa.isLoading || scoreQuery.isLoading ? 'Loading…' : 'Not calculated yet'}</small> : <>{readiness}<small>/100</small></>}
          </p>
          <p>Weighted result of the automatic quality checks.</p>
        </div>
        <div>
          <h2>Accessibility</h2>
          <p className="gb-score-value"><small>Not calculated yet</small></p>
          <p>Overall accessibility of the app.</p>
        </div>
      </div>
      {(axes.length > 0 || contrast.length > 0) && (
        <details className="gb-score-detail">
          <summary>Score details</summary>
          {axes.length > 0 && <ul aria-label="Readiness by area">{axes.map(axis => (
            <li key={axis.axis_id} data-testid="axis-score" data-axis={axis.axis_id}>
              <span>{AXIS_LABELS[axis.axis_id] ?? axis.label}</span>
              <strong>{axis.score == null ? 'Not calculated yet' : `${axis.score}/100`}</strong>
            </li>
          ))}</ul>}
          {contrast.length > 0 && <>
            <h3>Theme contrast checks</h3>
            <ul>{contrast.map((pair, i) => <li key={i}>
              <span>{pair.foreground} / {pair.background}</span>
              <strong>{pair.ratio}:1 · {pair.passes_aa ? 'AA pass' : 'AA fail'}</strong>
            </li>)}</ul>
          </>}
        </details>
      )}
      {items.length > 0 && <section className="gb-to-review" aria-labelledby="gb-to-review">
        <h2 id="gb-to-review">To review <span>{items.length}</span></h2>
        <ReviewList items={items.slice(0, 3)} />
        {items.length > 3 && <details><summary>Show {items.length - 3} more</summary><ReviewList items={items.slice(3)} /></details>}
      </section>}
      {stats.length > 0 && <details className="gb-run-details">
        <summary>Run details</summary>
        <dl>{stats.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {source === 'api' && projectId && plan.parsed && shots?.map((_, index) => (
          <a key={index} href={endpoints.syncPlanScreenshot(projectId, plan.parsed!.version, index)} target="_blank" rel="noreferrer">Open capture {index + 1}</a>
        ))}
      </details>}
    </m.section>
  )
}

function ReviewList({ items }: { items: ReviewItem[] }) {
  return <ul>{items.map(item => (
    <li key={JSON.stringify([item.text, item.location, item.origin])}>
      {item.priority === 0 && <strong className="gb-review-blocking">Blocking · </strong>}
      {item.location && <strong>{item.location} · </strong>}{item.text}
      {item.action && <> · {item.action}</>}
      {item.origin && <OriginBadge origin={item.origin} plain englishLabel={item.origin.replaceAll('_', ' ')} />}
    </li>
  ))}</ul>
}
