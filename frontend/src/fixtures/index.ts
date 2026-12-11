// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Exemples valides de schemas/examples/valid/, typés avec les types générés.
import type { AgentResult, AppBlueprint, AssetInventory, BrandDesign, BusinessDna, CompetitiveIntelligence, ContentPackage, CrawlReport, ExtractionBatch, FinalDecisionPackage, GoodbarberCapabilities, GoodbarberSyncPlan, KnowledgeFact, MobileStrategy, ProjectIntake, QaReport, RunMetrics, SourceDocument, SourceRegistry, ValidationDecision, WorkflowEvent } from '../types/generated'
import agentResult from './typed/agent-result'
import appBlueprint from './typed/app-blueprint'
import assetInventory from './typed/asset-inventory'
import brandDesign from './typed/brand-design'
import businessDna from './typed/business-dna'
import competitiveIntelligence from './typed/competitive-intelligence'
import contentPackage from './typed/content-package'
import crawlReport from './typed/crawl-report'
import extractionBatch from './typed/extraction-batch'
import finalDecisionPackage from './typed/final-decision-package'
import goodbarberCapabilities from './typed/goodbarber-capabilities'
import goodbarberSyncPlan from './typed/goodbarber-sync-plan'
import knowledgeFact from './typed/knowledge-fact'
import mobileStrategy from './typed/mobile-strategy'
import projectIntake from './typed/project-intake'
import qaReport from './typed/qa-report'
import runMetrics from './typed/run-metrics'
import sourceDocument from './typed/source-document'
import sourceRegistry from './typed/source-registry'
import validationDecision from './typed/validation-decision'
import workflowEvent from './typed/workflow-event'

export interface Fixtures {
  agentResult: AgentResult
  appBlueprint: AppBlueprint
  assetInventory: AssetInventory
  brandDesign: BrandDesign
  businessDna: BusinessDna
  competitiveIntelligence: CompetitiveIntelligence
  contentPackage: ContentPackage
  crawlReport: CrawlReport
  extractionBatch: ExtractionBatch
  finalDecisionPackage: FinalDecisionPackage
  goodbarberCapabilities: GoodbarberCapabilities
  goodbarberSyncPlan: GoodbarberSyncPlan
  knowledgeFact: KnowledgeFact
  mobileStrategy: MobileStrategy
  projectIntake: ProjectIntake
  qaReport: QaReport
  runMetrics: RunMetrics
  sourceDocument: SourceDocument
  sourceRegistry: SourceRegistry
  validationDecision: ValidationDecision
  workflowEvent: WorkflowEvent
}

export const fixtures: Fixtures = { agentResult, appBlueprint, assetInventory, brandDesign, businessDna, competitiveIntelligence, contentPackage, crawlReport, extractionBatch, finalDecisionPackage, goodbarberCapabilities, goodbarberSyncPlan, knowledgeFact, mobileStrategy, projectIntake, qaReport, runMetrics, sourceDocument, sourceRegistry, validationDecision, workflowEvent }

export type FixtureName = keyof Fixtures

/** Fichier source de chaque fixture (pour le test de synchronisation). */
export const FIXTURE_FILES: Record<FixtureName, string> = {
  agentResult: 'agent-result.json',
  appBlueprint: 'app-blueprint.json',
  assetInventory: 'asset-inventory.json',
  brandDesign: 'brand-design.json',
  businessDna: 'business-dna.json',
  competitiveIntelligence: 'competitive-intelligence.json',
  contentPackage: 'content-package.json',
  crawlReport: 'crawl-report.json',
  extractionBatch: 'extraction-batch.json',
  finalDecisionPackage: 'final-decision-package.json',
  goodbarberCapabilities: 'goodbarber-capabilities.json',
  goodbarberSyncPlan: 'goodbarber-sync-plan.json',
  knowledgeFact: 'knowledge-fact.json',
  mobileStrategy: 'mobile-strategy.json',
  projectIntake: 'project-intake.json',
  qaReport: 'qa-report.json',
  runMetrics: 'run-metrics.json',
  sourceDocument: 'source-document.json',
  sourceRegistry: 'source-registry.json',
  validationDecision: 'validation-decision.json',
  workflowEvent: 'workflow-event.json',
}
