import { useArtifactRef } from '../../api/hooks'
import { reviewItems } from '../../features/create/finalSummary'
import type { AppBlueprint, BusinessDna, ContentPackage, FinalDecisionPackage, GoodbarberSyncPlan, QaReport } from '../../types/generated'

/**
 * Éléments à vérifier du run, une seule liste dédoublonnée (reviewItems) : « Before you publish » en montre les
 * bloquants et les informations à fournir, les détails du run montrent les suggestions.
 */
export function useReviewItems(refs: Record<string, string>, blueprint: AppBlueprint | null | undefined, openReviews?: string[]) {
  const qa = useArtifactRef<QaReport>(refs.qa_report)
  const plan = useArtifactRef<GoodbarberSyncPlan>(refs.goodbarber_sync_plan)
  const decisions = useArtifactRef<FinalDecisionPackage>(refs.final_decision_package)
  const dna = useArtifactRef<BusinessDna>(refs.business_dna)
  const content = useArtifactRef<ContentPackage>(refs.content_package)
  return reviewItems({ qa: qa.data, blueprint, decisions: decisions.data, dna: dna.data, plan: plan.data, content: content.data, openReviews })
}
