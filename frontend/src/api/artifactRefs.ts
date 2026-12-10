import { fixtures } from '../fixtures'
import { exampleFixtures } from '../data/exampleScenario'

export interface ParsedArtifactRef {
  ref: string
  /** Type d'artefact tel qu'écrit dans la référence, ex. `business_dna`. */
  kind: string
  version: number
}

/** Fixture de chaque type d'artefact référençable (mode « Exemples ») ; inventaire, contenus et blueprint : ceux du scénario courant (P10G). */
export const FIXTURE_BY_REF_KIND: Record<string, unknown> = {
  project_intake: fixtures.projectIntake,
  source_registry: fixtures.sourceRegistry,
  crawl_report: fixtures.crawlReport,
  get asset_inventory() {
    return exampleFixtures().assetInventory
  },
  extraction_batch: fixtures.extractionBatch,
  business_dna: fixtures.businessDna,
  competitive_intelligence: fixtures.competitiveIntelligence,
  mobile_strategy: fixtures.mobileStrategy,
  brand_design: fixtures.brandDesign,
  get content_package() {
    return exampleFixtures().contentPackage
  },
  final_decision_package: fixtures.finalDecisionPackage,
  get app_blueprint() {
    return exampleFixtures().appBlueprint
  },
  goodbarber_capabilities: fixtures.goodbarberCapabilities,
  goodbarber_sync_plan: fixtures.goodbarberSyncPlan,
  qa_report: fixtures.qaReport,
  run_metrics: fixtures.runMetrics,
}

/** Même motif que `ArtifactRef` dans common.schema.json. */
const REF_PATTERN = new RegExp(`^(${Object.keys(FIXTURE_BY_REF_KIND).join('|')}):v([0-9]+)$`)

/** `business_dna:v3` → { kind: 'business_dna', version: 3 } ; null si la référence ne suit pas le schéma. */
export function parseArtifactRef(ref: string | null | undefined): ParsedArtifactRef | null {
  if (!ref) return null
  const match = REF_PATTERN.exec(ref)
  if (!match) return null
  return { ref, kind: match[1], version: Number(match[2]) }
}
