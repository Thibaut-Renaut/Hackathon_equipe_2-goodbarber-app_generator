import type { AppBlueprint, BusinessDna, ContentPackage, FinalDecisionPackage, GoodbarberSyncPlan, QaReport } from '../../types/generated'
import type { OriginValue } from '../../components/origin'

export interface ReviewItem {
  text: string
  location?: string
  origin?: OriginValue
  action?: string
  priority: number
}

interface ReviewInputs {
  qa?: QaReport
  blueprint?: AppBlueprint | null
  decisions?: FinalDecisionPackage
  plan?: GoodbarberSyncPlan
  content?: ContentPackage
  dna?: BusinessDna
  openReviews?: string[]
}

export function reviewItems({ qa, blueprint, decisions, plan, content, dna, openReviews }: ReviewInputs): ReviewItem[] {
  const sections = blueprint?.sections ?? []
  const title = (ref: string) => sections.find(section => section.section_id === ref)?.title
  const locations = (refs?: string[]) => refs?.map(title).filter(Boolean).join(', ')
  const items: ReviewItem[] = []
  const add = (text: string, priority: number, location?: string, origin?: OriginValue, action?: string) => {
    if (text) items.push({ text, priority, location, origin, action })
  }

  for (const check of qa?.checks ?? []) {
    if (check.status === 'failed' || check.status === 'warning') {
      const blocking = qa?.blocking_issues?.includes(check.message) || check.severity === 'critical'
      add(check.message, blocking ? 0 : check.status === 'failed' ? 1 : 2, locations(check.related_refs))
    }
  }
  for (const issue of qa?.blocking_issues ?? []) {
    if (!items.some(item => item.text === issue)) add(issue, 0)
  }
  for (const decision of decisions?.human_decisions_required ?? []) {
    add(decision.topic, decision.blocking ? 0 : 3, locations(decision.related_refs))
  }
  for (const message of openReviews ?? []) add(message, 1)
  for (const op of plan?.operations ?? []) {
    if (!['failed', 'skipped', 'rolled_back_manually'].includes(op.status)) continue
    const section = title(op.target_element.split(':')[0])
    add([op.expected_effect || op.target_element, op.result?.error_message || op.status].join(' · '), 1, section)
  }
  for (const task of plan?.manual_checklist ?? []) {
    if (!task.done) add(task.task, 2, task.blueprint_element ? title(task.blueprint_element) : undefined)
  }
  for (const action of qa?.recommended_actions ?? []) {
    if (!items.some(item => item.text === action)) add(action, 2)
  }
  const home = blueprint?.home
  if (home?.headline_origin === 'generated_proposal') add(home.headline, 3, 'Home', home.headline_origin)
  for (const item of content?.items ?? []) {
    if (item.status !== 'needs_review') continue
    const owner = sections.filter(section => section.content_refs.includes(item.content_id)).map(section => section.title).join(', ')
    add(item.title, 3, owner, item.origin_type)
  }
  for (const question of decisions?.unresolved_questions ?? []) add(question, 4)
  for (const question of dna?.questions_for_user ?? []) add(question, 4)
  for (const gap of dna?.gaps ?? []) add(gap.description, 4, undefined, undefined, gap.recommended_action?.replaceAll('_', ' '))
  for (const gap of content?.gaps ?? []) add(gap.description, 4, undefined, undefined, gap.proposed_action?.replaceAll('_', ' '))
  const seen = new Set<string>()
  return items.sort((a, b) => a.priority - b.priority).filter(item => {
    const key = JSON.stringify([item.text, item.location || '', item.origin])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function syncCounts(plan?: GoodbarberSyncPlan) {
  if (!plan?.operations) return null
  const verified = plan.operations.filter(op => op.status === 'verified')
  const created = new Set(verified.filter(op => op.operation_type === 'create' && op.tool_name === 'content.add_section').map(op => op.target_element))
  return {
    created: created.size,
    verified: verified.length,
    executed: plan.operations.filter(op => op.status === 'executed').length,
    failed: plan.operations.filter(op => op.status === 'failed').length,
    skipped: plan.operations.filter(op => op.status === 'skipped').length,
  }
}
