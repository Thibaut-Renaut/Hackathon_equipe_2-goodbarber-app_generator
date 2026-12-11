/**
 * Écritures du parcours client (/generate) : création du projet, lancement du run, validation humaine.
 * Routes PROVISOIRES (P04), déclarées dans `endpoints.ts` ; le backend ne les sert pas encore (P10D).
 * Contrat de la saisie : frontend/docs/EVENTS_CONTRACT.md, section « Saisie du projet ».
 */
import { apiPost } from './client'
import { endpoints } from './endpoints'
import type { IntakeRequest } from '../features/create/intake'

export interface LaunchedRun {
  projectId: string
  runId: string
}

/** Crée le projet à partir de la saisie, puis lance son run. Aucune nouvelle tentative automatique (écritures). */
export async function launchRun(intake: IntakeRequest): Promise<LaunchedRun> {
  const project = await apiPost<{ project_id?: unknown }>(endpoints.createProject(), intake)
  if (typeof project?.project_id !== 'string') throw new Error('Réponse inattendue de POST /api/projects : project_id absent')
  const run = await apiPost<{ run_id?: unknown }>(endpoints.createRun(), { project_id: project.project_id })
  if (typeof run?.run_id !== 'string') throw new Error('Réponse inattendue de POST /api/runs : run_id absent')
  return { projectId: project.project_id, runId: run.run_id }
}

/**
 * Validation « Looks good » d'une demande `review_required`.
 * SEUL point d'appel de la route de validation : pour passer à `POST /api/runs/{id}/decisions` (P11, corps
 * `validation-decision`), ne modifier que cette fonction.
 */
export async function approveReview(runId: string, reviewId: string | null): Promise<void> {
  await apiPost<unknown>(endpoints.approveRun(runId), reviewId ? { review_id: reviewId } : {})
}

/**
 * « Prévenez-moi » (P10I) : demande l'envoi d'un e-mail quand l'app est prête (`POST /api/runs/{id}/notify`,
 * corps `{ email }`, EVENTS_CONTRACT.md §6). Route PROVISOIRE, pas encore servie : n'est appelée que si
 * `CLIENT_CAPABILITIES.emailWhenReady` est vrai. Aucune nouvelle tentative automatique.
 */
export async function requestReadyEmail(runId: string, email: string): Promise<void> {
  await apiPost<unknown>(endpoints.notifyRun(runId), { email })
}
