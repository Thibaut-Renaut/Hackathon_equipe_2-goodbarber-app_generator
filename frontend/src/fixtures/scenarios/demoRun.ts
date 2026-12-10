/**
 * Scénario d'exemple (mode « Exemples ») : la suite des `workflow-event` d'un run complet.
 *
 * Organisation FICTIVE : « Hôtel Les Jardins du Golfe », la même que les fixtures de
 * schemas/examples/valid (domaines en .example, aucune vraie entreprise). Les identifiants
 * (`prj_demo`, `run_demo1`, `src_*`, `doc_*`) et les horodatages concordent avec ces fixtures :
 * la fixture run-metrics (09:00:00 → 09:06:30, crawl 09:02:00 pendant 40 s, extraction 09:02:45
 * pendant 60 s, 1 intervention humaine de 60 s) est l'artefact final de ce run.
 *
 * Écrit à la main (ce n'est pas une copie de schemas/examples) ; chaque événement est vérifié par
 * `satisfies WorkflowEvent` et par src/test/scenario.test.ts (contraintes du schéma non exprimées
 * dans le type : message ≤ 500 caractères, `data` plat, motif des références d'artefact).
 * Les clés de `data` suivent frontend/docs/EVENTS_CONTRACT.md.
 */
import type { WorkflowEvent } from '../../types/generated'

type ScenarioEvent = Omit<WorkflowEvent, 'schema_version' | 'run_id' | 'seq'>

const RUN_ID = 'run_demo1'
const DAY = '2026-12-10T'

const at = (time: string) => `${DAY}${time}Z`

const steps: ScenarioEvent[] = [
  // — intake —
  {
    ts: at('09:00:00'),
    type: 'run_started',
    node: 'intake',
    message: 'Run démarré pour « Hôtel Les Jardins du Golfe » (organisation fictive des données d’exemple), profil demo.',
    data: { project_id: 'prj_demo', mode: 'live', limits_profile: 'demo' },
  },
  { ts: at('09:00:00'), type: 'node_started', node: 'intake', message: 'Lecture de la saisie du projet' },
  {
    ts: at('09:00:02'),
    type: 'artifact_created',
    node: 'intake',
    message: 'Saisie du projet validée : 1 URL fournie, autonomie « review_before_sync »',
    artifact_ref: 'project_intake:v1',
  },
  { ts: at('09:00:02'), type: 'node_completed', node: 'intake', message: 'Saisie du projet prête', data: { duration_ms: 2000, llm_calls: 0 } },

  // — source_discovery —
  { ts: at('09:00:03'), type: 'node_started', node: 'source_discovery', message: 'Recherche des sources (Exa, Tavily, open data)' },
  {
    ts: at('09:00:05'),
    type: 'source_discovered',
    node: 'source_discovery',
    message: 'Site officiel retenu : jardins-du-golfe.example (URL fournie)',
    data: {
      source_id: 'src_site',
      url: 'https://jardins-du-golfe.example/',
      domain: 'jardins-du-golfe.example',
      display_name: 'Site officiel',
      source_type: 'official_website',
      discovery_method: 'user_input',
      status: 'qualified',
      officiality: 'confirmed_official',
      relevance: 1,
      reason: "Site officiel de l'entité",
    },
  },
  {
    ts: at('09:00:20'),
    type: 'source_discovered',
    node: 'source_discovery',
    message: 'Jeu de données open data trouvé sur data.corsica : hébergements collectifs classés',
    data: {
      source_id: 'src_od_classement',
      url: 'https://data.corsica/data-fair/api/v1/datasets/ghtwns803tm5tleerlhqnwdx/lines?q=jardins%20du%20golfe',
      domain: 'data.corsica',
      display_name: 'Hébergements collectifs classés en France',
      source_type: 'open_data',
      discovery_method: 'open_data_portal',
      status: 'qualified',
      officiality: 'third_party',
      relevance: 0.8,
      reason: "Classement officiel permettant de corroborer le nombre d'étoiles",
    },
  },
  {
    ts: at('09:00:31'),
    type: 'source_discovered',
    node: 'source_discovery',
    message: 'Source rejetée : jardins-du-golfe-paris.example (homonyme)',
    data: {
      source_id: 'src_homonym',
      url: 'https://jardins-du-golfe-paris.example/',
      domain: 'jardins-du-golfe-paris.example',
      source_type: 'other',
      discovery_method: 'tavily',
      status: 'rejected',
      officiality: 'unknown',
      relevance: 0.05,
      reason: "Homonyme situé à Paris, sans lien avec l'entité",
    },
  },
  {
    ts: at('09:00:32'),
    type: 'decision_explained',
    node: 'source_discovery',
    message: 'J’écarte jardins-du-golfe-paris.example : même nom, mais situé à Paris, sans lien avec l’hôtel de Porticcio.',
    data: { source_id: 'src_homonym' },
  },
  {
    ts: at('09:01:40'),
    type: 'warning',
    node: 'source_discovery',
    message: 'Aucun profil social ni article de presse trouvé après 4 requêtes : couverture incomplète.',
    data: { code: 'coverage_gap' },
  },
  {
    ts: at('09:01:50'),
    type: 'artifact_created',
    node: 'source_discovery',
    message: 'Registre des sources : 3 découvertes, 2 qualifiées, 1 rejetée',
    artifact_ref: 'source_registry:v1',
    data: { discovered: 3, qualified: 2, rejected: 1 },
  },
  { ts: at('09:01:50'), type: 'node_completed', node: 'source_discovery', message: 'Découverte terminée', data: { duration_ms: 107000, llm_calls: 3 } },

  // — crawl_plan / crawl —
  { ts: at('09:01:55'), type: 'node_started', node: 'crawl_plan', message: 'Choix des pages à collecter' },
  { ts: at('09:02:00'), type: 'node_completed', node: 'crawl_plan', message: '3 pages planifiées', data: { duration_ms: 5000, llm_calls: 0, pages_planned: 3 } },
  { ts: at('09:02:00'), type: 'node_started', node: 'crawl', message: 'Collecte des pages (Firecrawl) et des lignes open data' },
  {
    ts: at('09:02:12'),
    type: 'document_stored',
    node: 'crawl',
    message: 'Page d’accueil collectée',
    data: { document_id: 'doc_home', source_id: 'src_site', url: 'https://jardins-du-golfe.example/' },
  },
  {
    ts: at('09:02:25'),
    type: 'document_stored',
    node: 'crawl',
    message: 'Page « Chambres » collectée',
    data: { document_id: 'doc_rooms', source_id: 'src_site', url: 'https://jardins-du-golfe.example/chambres' },
  },
  {
    ts: at('09:02:31'),
    type: 'document_stored',
    node: 'crawl',
    message: 'Lignes open data collectées (classement)',
    data: { document_id: 'doc_od_classement', source_id: 'src_od_classement' },
  },
  {
    ts: at('09:02:40'),
    type: 'cost_update',
    node: 'crawl',
    message: 'Coût provisoire : collecte Firecrawl comptée',
    data: { cost_usd: 0.02, llm_calls: 3, input_tokens: 4200, output_tokens: 900 },
  },
  { ts: at('09:02:40'), type: 'artifact_created', node: 'crawl', message: 'Rapport de collecte : 3 documents, 0 échec', artifact_ref: 'crawl_report:v1' },
  {
    ts: at('09:02:40'),
    type: 'artifact_created',
    node: 'crawl',
    message: 'Inventaire des médias : 23 détectés, 12 téléchargés, 11 écartés',
    artifact_ref: 'asset_inventory:v1',
    data: { assets_detected: 23, assets_downloaded: 12, assets_skipped: 11 },
  },
  { ts: at('09:02:40'), type: 'node_completed', node: 'crawl', message: 'Collecte terminée', data: { duration_ms: 40000, llm_calls: 0, cost_usd: 0.02 } },

  // — branche parallèle : charte / extraction —
  { ts: at('09:02:41'), type: 'node_started', node: 'brand_extraction', message: 'Mesure de la charte sur la page d’accueil (Playwright)' },
  { ts: at('09:02:45'), type: 'node_started', node: 'semantic_extraction', message: 'Extraction des faits, page par page' },
  {
    ts: at('09:03:10'),
    type: 'facts_extracted',
    node: 'semantic_extraction',
    message: '9 faits extraits de la page d’accueil (1 citation rejetée)',
    data: { document_id: 'doc_home', facts: 9, quotes_rejected: 1 },
  },
  {
    ts: at('09:03:30'),
    type: 'facts_extracted',
    node: 'semantic_extraction',
    message: '6 faits extraits de la page « Chambres »',
    data: { document_id: 'doc_rooms', facts: 6, quotes_rejected: 0 },
  },
  {
    ts: at('09:03:35'),
    type: 'artifact_created',
    node: 'brand_extraction',
    message: 'Charte mesurée : couleurs des boutons et du header, polices des titres et du texte, logo',
    artifact_ref: 'brand_design:v1',
  },
  { ts: at('09:03:35'), type: 'node_completed', node: 'brand_extraction', message: 'Charte prête', data: { duration_ms: 54000, llm_calls: 1 } },
  {
    ts: at('09:03:42'),
    type: 'facts_extracted',
    node: 'semantic_extraction',
    message: 'Classement 3 étoiles corroboré par l’open data',
    data: { document_id: 'doc_od_classement', facts: 1, quotes_rejected: 0 },
  },
  { ts: at('09:03:45'), type: 'artifact_created', node: 'semantic_extraction', message: 'Lot d’extraction : 16 faits à citation vérifiée', artifact_ref: 'extraction_batch:v1' },
  { ts: at('09:03:45'), type: 'node_completed', node: 'semantic_extraction', message: 'Extraction terminée', data: { duration_ms: 60000, llm_calls: 12 } },

  // — business_dna / mobile_strategy —
  { ts: at('09:03:46'), type: 'node_started', node: 'business_dna', message: 'Synthèse du Business DNA' },
  {
    ts: at('09:04:05'),
    type: 'decision_explained',
    node: 'business_dna',
    message: 'Public principal : familles en vacances — inféré de faits observés (chambres familiales, plage à proximité).',
  },
  { ts: at('09:04:10'), type: 'artifact_created', node: 'business_dna', message: 'Business DNA : modules observés et inférés distingués', artifact_ref: 'business_dna:v1' },
  { ts: at('09:04:10'), type: 'node_completed', node: 'business_dna', message: 'Business DNA prêt', data: { duration_ms: 24000, llm_calls: 1 } },
  { ts: at('09:04:11'), type: 'node_started', node: 'mobile_strategy', message: 'Choix de la stratégie mobile' },
  {
    ts: at('09:04:20'),
    type: 'decision_explained',
    node: 'mobile_strategy',
    message: 'Archétype retenu : séjour hôtelier — réserver et préparer son arrivée passent avant l’actualité.',
    artifact_ref: 'mobile_strategy:v1',
  },
  { ts: at('09:04:25'), type: 'node_completed', node: 'mobile_strategy', message: 'Stratégie prête', data: { duration_ms: 14000, llm_calls: 1 } },

  // — app_architect —
  { ts: at('09:04:26'), type: 'node_started', node: 'app_architect', message: 'Conception de l’app à partir des capacités GoodBarber vérifiées' },
  {
    ts: at('09:04:38'),
    type: 'decision_explained',
    node: 'app_architect',
    message: 'Rubrique « Chambres » retenue : objectif critique « réserver » et 6 faits sourcés sur la page Chambres.',
  },
  {
    ts: at('09:04:42'),
    type: 'decision_explained',
    node: 'app_architect',
    message: 'Pas de rubrique Actualités : aucune actualité trouvée dans les sources, rien n’est inventé.',
  },
  {
    ts: at('09:04:46'),
    type: 'artifact_created',
    node: 'app_architect',
    message: 'Contenus de l’app prêts : 3 contenus, dont 1 généré à valider',
    artifact_ref: 'content_package:v1',
  },
  { ts: at('09:04:48'), type: 'artifact_created', node: 'app_architect', message: 'Blueprint de l’app prêt (brouillon)', artifact_ref: 'app_blueprint:v1' },
  {
    ts: at('09:04:50'),
    type: 'cost_update',
    node: 'app_architect',
    message: 'Coût LLM non calculé : prix du modèle absent de config/pricing.json',
    data: { cost_usd: null, llm_calls: 20, input_tokens: 60000, output_tokens: 15000 },
  },
  { ts: at('09:04:50'), type: 'node_completed', node: 'app_architect', message: 'Architecture terminée', data: { duration_ms: 24000, llm_calls: 2, cost_usd: null } },

  // — sync_planner + validation humaine —
  { ts: at('09:04:51'), type: 'node_started', node: 'sync_planner', message: 'Plan de synchronisation GoodBarber (dry-run)' },
  {
    ts: at('09:05:00'),
    type: 'artifact_created',
    node: 'sync_planner',
    message: 'Plan de synchronisation : créations et mises à jour calculées en dry-run',
    artifact_ref: 'goodbarber_sync_plan:v1',
  },
  { ts: at('09:05:00'), type: 'node_completed', node: 'sync_planner', message: 'Plan prêt pour validation', data: { duration_ms: 9000, llm_calls: 0 } },
  {
    ts: at('09:05:00'),
    type: 'review_required',
    node: 'sync_approval',
    message: 'Validation humaine requise avant toute écriture dans GoodBarber.',
    artifact_ref: 'goodbarber_sync_plan:v1',
    data: { review_id: 'rev_sync1' },
  },
  {
    ts: at('09:06:00'),
    type: 'review_resolved',
    node: 'sync_approval',
    message: 'Plan approuvé par l’utilisateur : la synchronisation peut commencer.',
    data: { review_id: 'rev_sync1', decision: 'approved' },
  },

  // — goodbarber_sync —
  { ts: at('09:06:01'), type: 'node_started', node: 'goodbarber_sync', message: 'Synchronisation GoodBarber du plan approuvé' },
  {
    ts: at('09:06:06'),
    type: 'sync_operation',
    node: 'goodbarber_sync',
    message: 'Rubrique « Chambres » créée puis relue',
    data: { operation_id: 'op_1', action: 'create', status: 'verified' },
  },
  {
    ts: at('09:06:10'),
    type: 'sync_operation',
    node: 'goodbarber_sync',
    message: 'Couleur principale du thème mise à jour puis relue',
    data: { operation_id: 'op_2', action: 'update', status: 'verified' },
  },
  {
    ts: at('09:06:14'),
    type: 'preview_updated',
    node: 'goodbarber_sync',
    message: 'Prévisualisation GoodBarber actualisée',
    data: { preview_url: 'https://preview.example/jardins-du-golfe' },
  },
  { ts: at('09:06:15'), type: 'node_completed', node: 'goodbarber_sync', message: 'Synchronisation vérifiée', data: { duration_ms: 14000, llm_calls: 0 } },

  // — qa / report —
  { ts: at('09:06:16'), type: 'node_started', node: 'qa', message: 'Contrôles qualité' },
  {
    ts: at('09:06:22'),
    type: 'warning',
    node: 'qa',
    message: '2 contenus générés restent à valider avant publication.',
    data: { code: 'generated_content_pending' },
  },
  { ts: at('09:06:25'), type: 'artifact_created', node: 'qa', message: 'Rapport QA : réussi avec avertissements', artifact_ref: 'qa_report:v1' },
  { ts: at('09:06:25'), type: 'node_completed', node: 'qa', message: 'QA terminée', data: { duration_ms: 9000, llm_calls: 0 } },
  { ts: at('09:06:26'), type: 'node_started', node: 'report', message: 'Calcul du temps et du coût du run' },
  { ts: at('09:06:30'), type: 'artifact_created', node: 'report', message: 'Temps et coût du run enregistrés', artifact_ref: 'run_metrics:v1' },
  { ts: at('09:06:30'), type: 'node_completed', node: 'report', message: 'Rapport prêt', data: { duration_ms: 4000, llm_calls: 0 } },
  {
    ts: at('09:06:30'),
    type: 'run_completed',
    node: 'report',
    message: 'Run terminé en 6 min 30 s, dont 1 min d’attente pour 1 validation humaine.',
  },
]

/** Le scénario complet, numéroté (seq 1…n). */
export const DEMO_RUN_SCENARIO: WorkflowEvent[] = steps.map(
  (event, index) =>
    ({
      schema_version: '2.0.0',
      run_id: RUN_ID,
      seq: index + 1,
      artifact_ref: null,
      ...event,
    }) satisfies WorkflowEvent,
)

export const DEMO_RUN_ID = RUN_ID
