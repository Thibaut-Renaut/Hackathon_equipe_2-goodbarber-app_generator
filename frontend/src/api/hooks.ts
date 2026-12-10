import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useDataSource, type DataSource } from '../data/DataSourceContext'
import { useRunContext } from '../data/runContext'
import type { WorkflowEvent } from '../types/generated'
import { FIXTURE_ARTIFACTS, FIXTURE_EVENTS, type ArtifactKind, type ArtifactTypes } from './artifacts'
import { apiGet, shouldRetry } from './client'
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
        : apiGet<ArtifactTypes[K]>(endpoints.latestArtifact(projectId!, kind), { signal }),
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
