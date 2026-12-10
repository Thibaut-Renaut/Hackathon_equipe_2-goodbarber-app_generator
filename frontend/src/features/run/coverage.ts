import type { SourceRegistry } from '../../types/generated'
import type { LiveSource } from './derive'

export interface CoverageCounts {
  discovered: number
  qualified: number
  crawled: number
  failed: number
  blocked: number
  rejected: number
  queriesRun: number | undefined
  /** undefined : inconnu tant que le registre n'existe pas. */
  missingTypes: string[] | undefined
  /** Valeurs tirées des événements en direct, avant le registre. */
  provisional: boolean
}

/** Couverture selon le registre (fait foi) ou, à défaut, selon les sources reçues en direct. */
export function coverageFrom(registry: SourceRegistry | undefined, liveSources: readonly LiveSource[]): CoverageCounts {
  if (registry) {
    const c = registry.coverage
    return {
      discovered: c.discovered,
      qualified: c.qualified,
      crawled: c.crawled,
      failed: c.failed,
      blocked: c.blocked,
      rejected: c.rejected,
      queriesRun: c.queries_run,
      missingTypes: c.source_types_missing ?? [],
      provisional: false,
    }
  }
  const count = (...statuses: string[]) => liveSources.filter((source) => source.status && statuses.includes(source.status)).length
  return {
    discovered: liveSources.length,
    // une source collectée a d'abord été qualifiée
    qualified: count('qualified', 'queued', 'crawled', 'partially_crawled', 'failed', 'blocked'),
    crawled: count('crawled', 'partially_crawled'),
    failed: count('failed'),
    blocked: count('blocked'),
    rejected: count('rejected'),
    queriesRun: undefined,
    missingTypes: undefined,
    provisional: true,
  }
}
