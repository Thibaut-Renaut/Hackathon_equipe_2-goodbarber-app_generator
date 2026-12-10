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

  /** Historique JSON des événements persistés d'un run, triés par seq (le flux SSE de P04 reste /api/runs/{id}/events). */
  runEventsHistory: (runId: string) => `/api/runs/${seg(runId)}/events/history`,
}
