import { useId, useState } from 'react'
import { useArtifactRef } from '../../api/hooks'
import { reviewItems, type ReviewGroup, type ReviewItem } from '../../features/create/finalSummary'
import type { AppBlueprint, BusinessDna, ContentPackage, FinalDecisionPackage, GoodbarberSyncPlan, QaReport } from '../../types/generated'

const groups = [
  { id: 'blocking', label: 'Must fix before publishing', initial: 3 },
  { id: 'information', label: 'Information to provide', initial: 2 },
  { id: 'suggestions', label: 'Suggested improvements', initial: 1 },
] as const

export function ReviewPanel({ refs, blueprint, openReviews }: { refs: Record<string, string>; blueprint: AppBlueprint | null; openReviews?: string[] }) {
  const qa = useArtifactRef<QaReport>(refs.qa_report)
  const plan = useArtifactRef<GoodbarberSyncPlan>(refs.goodbarber_sync_plan)
  const decisions = useArtifactRef<FinalDecisionPackage>(refs.final_decision_package)
  const dna = useArtifactRef<BusinessDna>(refs.business_dna)
  const content = useArtifactRef<ContentPackage>(refs.content_package)
  const items = reviewItems({ qa: qa.data, blueprint, decisions: decisions.data, dna: dna.data, plan: plan.data, content: content.data, openReviews })
  if (!items.length) return null
  const sections = groups.map(group => {
    const rows = items.filter(item => item.group === group.id)
    return { ...group, rows, visible: Math.min(group.initial, rows.length) }
  })
  let remaining = 6 - sections.reduce((total, section) => total + section.visible, 0)
  for (const section of sections) {
    const extra = Math.min(remaining, section.rows.length - section.visible)
    section.visible += extra
    remaining -= extra
  }
  return <section className="gb-to-review" aria-label="To review">
    <h2>To review</h2>
    {sections.filter(section => section.rows.length > 0).map(section =>
      <ReviewSection key={section.id} group={section.id} label={section.label} rows={section.rows} visible={section.visible} />)}
  </section>
}

function ReviewSection({ group, label, rows, visible }: { group: ReviewGroup; label: string; rows: ReviewItem[]; visible: number }) {
  const [expanded, setExpanded] = useState(false)
  const id = useId()
  return <section aria-labelledby={id} className="gb-review-group" data-group={group}>
    <div className="gb-review-group-head">
      <h3 id={id}>{label}</h3>
      {rows.length > visible && <button type="button" aria-expanded={expanded} aria-controls={id + '-list'}
        aria-label={`${expanded ? 'Show fewer' : 'Show more'} · ${label}`} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Show less' : `+${rows.length - visible} more`}
      </button>}
    </div>
    <ul id={id + '-list'}>
      {(expanded ? rows : rows.slice(0, visible)).map(row => <li key={JSON.stringify([row.text, row.location])}>
        {row.location && <strong>{row.location} · </strong>}{row.text}
      </li>)}
    </ul>
  </section>
}
