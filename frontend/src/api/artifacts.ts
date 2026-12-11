import { fixtures } from '../fixtures'
import { exampleFixtures } from '../data/exampleScenario'
import type {
  AppBlueprint,
  BrandDesign,
  BusinessDna,
  GoodbarberSyncPlan,
  ProjectIntake,
  QaReport,
  RunMetrics,
  SourceRegistry,
  WorkflowEvent,
} from '../types/generated'

/**
 * Artefacts lus par le Studio. La clé est le type d'artefact tel qu'il apparaît dans `ArtifactRef`
 * (common.schema.json), ex. `business_dna` pour `business_dna:v3`.
 */
export interface ArtifactTypes {
  project_intake: ProjectIntake
  source_registry: SourceRegistry
  business_dna: BusinessDna
  brand_design: BrandDesign
  app_blueprint: AppBlueprint
  goodbarber_sync_plan: GoodbarberSyncPlan
  qa_report: QaReport
  run_metrics: RunMetrics
}

export type ArtifactKind = keyof ArtifactTypes

/** Libellés courts pour l'interface. */
export const ARTIFACT_LABELS: Record<ArtifactKind, string> = {
  project_intake: 'Saisie du projet',
  source_registry: 'Registre des sources',
  business_dna: 'ADN de l’activité',
  brand_design: 'Charte graphique',
  app_blueprint: 'Blueprint de l’app',
  goodbarber_sync_plan: 'Plan de synchronisation',
  qa_report: 'Rapport QA',
  run_metrics: 'Temps et coût de la génération',
}

/** Fixture correspondant à chaque artefact (mode « Exemples »). */
export const FIXTURE_ARTIFACTS: { [K in ArtifactKind]: ArtifactTypes[K] } = {
  project_intake: fixtures.projectIntake,
  source_registry: fixtures.sourceRegistry,
  business_dna: fixtures.businessDna,
  brand_design: fixtures.brandDesign,
  get app_blueprint() {
    return exampleFixtures().appBlueprint
  },
  goodbarber_sync_plan: fixtures.goodbarberSyncPlan,
  qa_report: fixtures.qaReport,
  run_metrics: fixtures.runMetrics,
}

/** Les fixtures ne contiennent qu'un événement : l'historique d'exemple en est la liste. */
export const FIXTURE_EVENTS: WorkflowEvent[] = [fixtures.workflowEvent]
