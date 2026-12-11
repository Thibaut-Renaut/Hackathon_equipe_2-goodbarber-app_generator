import qaRules from '../../../../config/qa_rules.json'
import type { AppBlueprint, BusinessDna, ContentPackage, FinalDecisionPackage, GoodbarberSyncPlan, QaReport } from '../../types/generated'
import { COPY } from './copy'

export type ReviewGroup = 'blocking' | 'information' | 'suggestions'
export interface ReviewItem {
  text: string
  location?: string
  group: ReviewGroup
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

const order: ReviewGroup[] = ['blocking', 'information', 'suggestions']
const normal = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

// Only merge descriptions of the same requested information. A mention of booking,
// for example, can also concern app objectives or integrations rather than booking links.
function informationTopic(text: string): string | undefined {
  const value = normal(text)
  if (/objectifs? prioritaires?|priority objectives?/.test(value)) return 'app objectives'
  if (/(systemes?|systems?)/.test(value) && /integr/.test(value)) return 'integrations'
  if (/horaires? d ouverture|opening hours/.test(value)) return 'opening hours'
  if (/informations? de contact|fiche de contact|moyens? de contact|contact details|contact information/.test(value) ||
      /telephone|phone number/.test(value) && /adresse|e mail|email|address/.test(value)) return 'contact details'
  if (/reservation|booking/.test(value) && /\b(url|liens?|links?)\b/.test(value)) return 'booking links'
  if (/\b(cse|associations)\b/.test(value) && /conditions|liens?|url/.test(value)) return 'member offer terms'
  if (/\b(photos?|images?)\b/.test(value) && /droits|rights/.test(value)) return 'photo rights'
  if (/\blogo\b/.test(value) && /fournir|documente|provide|missing/.test(value)) return 'logo file'
  if (/offres|offers/.test(value) && /responsable|maintenir a jour|maintain/.test(value)) return 'offer owner'
  if (/lieux|gtfs|coordonnees/.test(value) && /carte|ports|routes/.test(value)) return 'map locations'
  return undefined
}

export function reviewItems({ qa, blueprint, decisions, plan, content, dna, openReviews }: ReviewInputs): ReviewItem[] {
  const sections = blueprint?.sections ?? []
  const title = (ref: string) => sections.find(section => section.section_id === ref)?.title
  const locations = (refs?: string[]) => refs?.map(title).filter(Boolean).join(', ')
  const rows = new Map<string, ReviewItem>()
  function add(text: string, group: ReviewGroup, location?: string, topic?: string) {
    if (!text.trim()) return
    const key = topic ?? normal(text)
    // Keep distinct named locations when both sources specify them.
    const prior = rows.get(key)
    const scoped = prior?.location && location && prior.location !== location ? key + '/' + location : key
    const existing = rows.get(scoped)
    if (!existing || order.indexOf(group) < order.indexOf(existing.group)) rows.set(scoped, { text, group, location: location || existing?.location })
    else if (!existing.location) existing.location = location
  }

  for (const decision of decisions?.human_decisions_required ?? []) {
    add(decision.topic, decision.blocking ? 'blocking' : 'information', locations(decision.related_refs), informationTopic(decision.topic))
  }
  for (const question of [...(dna?.questions_for_user ?? []), ...(decisions?.unresolved_questions ?? [])]) {
    add(question, 'information', undefined, informationTopic(question))
  }

  const recommendations = new Set(qa?.recommended_actions ?? [])
  const reportedIssues = new Set<string>()
  for (const check of qa?.checks ?? []) {
    if (check.status !== 'failed' && check.status !== 'warning') continue
    reportedIssues.add(check.message)
    const action = qaRules.rules.find(rule => rule.check_id === check.check_id)?.action
    const recordedAction = action && recommendations.has(action) ? action : undefined
    if (recordedAction) recommendations.delete(recordedAction)
    const blocking = qa?.blocking_issues?.includes(check.message) || check.severity === 'critical'
    const coverage = check.check_id.startsWith('coverage.')
    add(coverage ? check.message : recordedAction ?? check.message, blocking ? 'blocking' : coverage ? 'information' : 'suggestions',
      locations(check.related_refs), coverage ? informationTopic(check.message) : undefined)
  }
  for (const issue of qa?.blocking_issues ?? []) {
    if (!reportedIssues.has(issue)) add(issue, 'blocking')
  }
  for (const message of openReviews ?? []) add(message, 'information')
  for (const op of plan?.operations ?? []) {
    if (!['failed', 'skipped', 'rolled_back_manually'].includes(op.status)) continue
    const section = title(op.target_element.split(':')[0])
    add([op.expected_effect || op.target_element, op.result?.error_message || COPY.final.operationStatus[op.status] || op.status].join(' · '), 'suggestions', section)
  }
  for (const task of plan?.manual_checklist ?? []) {
    if (!task.done) add(task.task, 'suggestions', task.blueprint_element ? title(task.blueprint_element) : undefined)
  }
  for (const action of recommendations) add(action, 'suggestions', undefined, informationTopic(action))
  for (const gap of [...(dna?.gaps ?? []), ...(content?.gaps ?? [])]) {
    add(gap.description, 'information', undefined, informationTopic(gap.description))
  }
  const home = blueprint?.home
  if (home?.headline_origin === 'generated_proposal') add(home.headline, 'suggestions', 'Accueil')
  for (const item of content?.items ?? []) {
    if (item.status !== 'needs_review') continue
    const owner = sections.filter(section => section.content_refs.includes(item.content_id)).map(section => section.title).join(', ')
    add(COPY.final.draftToReview(item.title), 'suggestions', owner)
  }
  return [...rows.values()]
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

/**
 * Accessibilité de la vue finale : les contrôles de contraste AA de la charte (brand_design.mobile_theme.contrast_checks)
 * et le contrôle QA brand.contrast_aa. Aucune note globale (elle n'existe pas dans les données) ; null si rien n'est mesuré.
 */
export function contrastSummary(
  pairs: readonly { passes_aa: boolean }[],
  qaCheck?: { status: string } | null,
): { text: string | null; failed: boolean } {
  const qaFailed = qaCheck?.status === 'failed'
  if (pairs.length > 0) {
    const passing = pairs.filter(pair => pair.passes_aa).length
    return { text: COPY.final.contrastSummary(passing, pairs.length), failed: passing < pairs.length || qaFailed }
  }
  if (qaCheck?.status === 'passed') return { text: COPY.final.contrastPasses, failed: false }
  if (qaFailed) return { text: COPY.final.contrastFails, failed: true }
  return { text: null, failed: false }
}
