import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useDataSource, type DataSource } from '../data/DataSourceContext'
import { useRunContext } from '../data/runContext'
import { fixtures } from '../fixtures'
import { useRecordedRun } from '../data/recordedRun'
import type { KnowledgeFact, WorkflowEvent } from '../types/generated'
import { FIXTURE_ARTIFACTS, FIXTURE_EVENTS, type ArtifactKind, type ArtifactTypes } from './artifacts'
import { parseArtifactRef, FIXTURE_BY_REF_KIND, type ParsedArtifactRef } from './artifactRefs'
import { ApiError, apiGet, shouldRetry } from './client'
import { endpoints } from './endpoints'

/**
 * Résultat d'une ressource du Studio : la requête TanStack Query, plus
 * - `source` : d'où vient la donnée (pour le bandeau « Données d'exemple ») ;
 * - `missingContext` : en mode API, aucun projet/run sélectionné (requête désactivée).
 */
export type ResourceResult<T> = UseQueryResult<T> & { source: DataSource; missingContext: 'project' | 'run' | null }

/** Dernière version d'un artefact, depuis l'API ou les fixtures selon le sélecteur de source. */
export function useArtifact<K extends ArtifactKind>(kind: K): ResourceResult<ArtifactTypes[K]> {
  const { source } = useDataSource()
  const { projectId } = useRunContext()
  const missingContext: 'project' | null = source === 'api' && !projectId ? 'project' : null
  const query = useQuery({
    queryKey: ['artifact', source, projectId, kind],
    queryFn: ({ signal }) =>
      source === 'fixtures'
        ? Promise.resolve(FIXTURE_ARTIFACTS[kind])
        : apiGet<{ data: ArtifactTypes[K] }>(endpoints.latestArtifact(projectId!, kind), { signal }).then(
            // la route /latest renvoie { ref, status, data } (P04) : le Studio ne lit que les données
            (res) => res.data,
          ),
    enabled: missingContext === null,
    retry: shouldRetry,
    staleTime: source === 'fixtures' ? Infinity : 30_000,
  })
  return Object.assign(query, { source, missingContext })
}

/** Événements persistés du run (historique). Le flux temps réel SSE (useRunEvents) arrive avec P10. */
export function useRunEventsHistory(): ResourceResult<WorkflowEvent[]> {
  const { source } = useDataSource()
  const { runId } = useRunContext()
  const missingContext: 'run' | null = source === 'api' && !runId ? 'run' : null
  const query = useQuery({
    queryKey: ['events', source, runId],
    queryFn: ({ signal }) =>
      source === 'fixtures'
        ? Promise.resolve(FIXTURE_EVENTS)
        : apiGet<WorkflowEvent[]>(endpoints.runEventsHistory(runId!), { signal }),
    select: (events) => [...events].sort((a, b) => a.seq - b.seq),
    enabled: missingContext === null,
    retry: shouldRetry,
    staleTime: source === 'fixtures' ? Infinity : 5_000,
  })
  return Object.assign(query, { source, missingContext })
}

/**
 * Version précise d'un artefact, désignée par sa référence (`business_dna:v3`), ou `null` tant qu'elle
 * n'est pas connue (requête désactivée). En mode Exemples : la fixture du même type, quelle que soit la version.
 * `T` n'est pas vérifié à l'exécution : l'appelant choisit le type attendu pour la référence.
 */
export function useArtifactRef<T = unknown>(ref: string | null | undefined): ResourceResult<T> & { parsed: ParsedArtifactRef | null } {
  const { source } = useDataSource()
  const { projectId } = useRunContext()
  const parsed = parseArtifactRef(ref)
  const recording = useRecordedRun()
  const missingContext: 'project' | null = source === 'api' && !projectId ? 'project' : null
  const query = useQuery({
    queryKey: ['artifact-ref', source, projectId, parsed?.ref ?? null],
    queryFn: ({ signal }) => {
      if (!parsed) return Promise.reject(new ApiError('not_found', `Référence d’artefact invalide : ${ref ?? '(vide)'}`))
      if (source === 'fixtures') {
        const fixture = recording ? recording.artifacts[parsed.ref] : FIXTURE_BY_REF_KIND[parsed.kind]
        return fixture === undefined
          ? Promise.reject(new ApiError('not_found', `Aucun exemple pour le type ${parsed.kind}`))
          : Promise.resolve(fixture as T)
      }
      return apiGet<T>(endpoints.artifactVersion(projectId!, parsed.kind, parsed.version), { signal })
    },
    enabled: missingContext === null && Boolean(ref) && (!recording || Object.hasOwn(recording.artifacts, ref!)),
    retry: shouldRetry,
    // une version d'artefact est immuable (ADR-021) : inutile de la relire
    staleTime: Infinity,
  })
  return Object.assign(query, { source, missingContext, parsed })
}

/**
 * Un fait (`knowledge-fact`) par son identifiant. En mode Exemples : seule la fixture knowledge-fact existe ;
 * un autre identifiant est « introuvable dans les données d'exemple » (jamais inventé).
 */
export function useFact(factId: string | null): ResourceResult<KnowledgeFact> {
  const { source } = useDataSource()
  const { projectId } = useRunContext()
  const missingContext: 'project' | null = source === 'api' && !projectId ? 'project' : null
  const query = useQuery({
    queryKey: ['fact', source, projectId, factId],
    queryFn: ({ signal }) => {
      if (source === 'fixtures') {
        return fixtures.knowledgeFact.fact_id === factId
          ? Promise.resolve(fixtures.knowledgeFact)
          : Promise.reject(new ApiError('not_found', `Fait ${factId} introuvable dans les données d’exemple.`))
      }
      return apiGet<KnowledgeFact>(endpoints.fact(projectId!, factId!), { signal })
    },
    enabled: missingContext === null && Boolean(factId),
    retry: shouldRetry,
    staleTime: Infinity,
  })
  return Object.assign(query, { source, missingContext })
}
