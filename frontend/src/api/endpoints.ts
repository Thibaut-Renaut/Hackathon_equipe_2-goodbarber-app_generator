/**
 * Chemins d'API PROVISOIRES attendus par le Studio — seul endroit où ils sont écrits.
 * Le backend ne sert aujourd'hui que /api/health ; les autres routes sont à aligner avec l'équipe
 * (voir le rapport P10A). Les artefacts sont indexés par projet (stockage P02 : project_id + type:vN),
 * les événements par run.
 */
import type { ArtifactKind } from './artifacts'

const seg = encodeURIComponent

export const endpoints = {
  health: () => '/api/health',

  /** Dernière version d'un artefact du projet (même type que `ArtifactRef` sans la version). */
  latestArtifact: (projectId: string, kind: ArtifactKind) => `/api/projects/${seg(projectId)}/artifacts/${seg(kind)}/latest`,

  /** Version précise d'un artefact (`business_dna:v3` → kind `business_dna`, version 3). PROVISOIRE (P10B). */
  artifactVersion: (projectId: string, kind: string, version: number) =>
    `/api/projects/${seg(projectId)}/artifacts/${seg(kind)}/v${version}`,

  /** Historique JSON des événements persistés d'un run, triés par seq (le flux SSE de P04 reste /api/runs/{id}/events). */
  runEventsHistory: (runId: string) => `/api/runs/${seg(runId)}/events/history`,

  /** Scores QA du run (Application Readiness Score + 5 axes, ADR-090) ; `available: false` tant que le nœud qa n'a pas tourné. */
  runScores: (runId: string) => `/api/runs/${seg(runId)}/scores`,

  /**
   * Flux SSE des `workflow-event` d'un run (route de P04). Reprise : `?last_seq=N` renvoie les événements
   * de seq > N (convention P10B, voir frontend/docs/EVENTS_CONTRACT.md) — le paramètre est PROVISOIRE.
   */
  runEvents: (runId: string, lastSeq = 0) =>
    `/api/runs/${seg(runId)}/events${lastSeq > 0 ? `?last_seq=${lastSeq}` : ''}`,

  /**
   * Fichier d'un asset téléchargé (`asset-inventory.assets[].local_path`), servi par le backend : images de
   * l'aperçu conçu et polices (`asset_type: font`). PROVISOIRE (P10C). Jamais l'URL d'origine (`source_url`).
   */
  asset: (projectId: string, assetId: string) => `/api/projects/${seg(projectId)}/assets/${seg(assetId)}`,

  /**
   * Capture n° `index` (0…n-1) de `goodbarber-sync-plan.preview.screenshot_paths`, servie par le backend
   * (le schéma ne contient que des chemins de fichiers). PROVISOIRE (P10C).
   */
  syncPlanScreenshot: (projectId: string, version: number, index: number) =>
    `/api/projects/${seg(projectId)}/artifacts/goodbarber_sync_plan/v${version}/screenshots/${index}`,

  /** Un fait (`knowledge-fact`) par son identifiant, pour ouvrir une preuve `fact_*`. PROVISOIRE (P10C). */
  fact: (projectId: string, factId: string) => `/api/projects/${seg(projectId)}/facts/${seg(factId)}`,

  /**
   * Création d'un projet à partir de la saisie (route P04). Corps : `project-intake` sans `project_id` ni
   * `created_at` (attribués par le backend) ; réponse : `{ project_id }`. PROVISOIRE (P10D, non servie par le backend).
   */
  createProject: () => '/api/projects',

  /** Lancement d'un run (route P04). Corps : `{ project_id }` ; réponse : `{ run_id }`. PROVISOIRE (P10D). */
  createRun: () => '/api/runs',

  /**
   * Validation humaine du plan avant synchronisation (route P04 `/approve`). Corps : `{ review_id }` (facultatif).
   * PROVISOIRE (P10D) : P11 prévoit `POST /api/runs/{id}/decisions` ; seul `approveReview` (api/runs.ts) l'appelle.
   */
  approveRun: (runId: string) => `/api/runs/${seg(runId)}/approve`,
  /** P10I, provisoire (EVENTS_CONTRACT.md §6) : « prévenez-moi par e-mail ». Non servie par le backend. */
  notifyRun: (runId: string) => `/api/runs/${seg(runId)}/notify`,
}
