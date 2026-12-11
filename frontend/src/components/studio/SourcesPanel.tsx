import { CaretRightIcon, DatabaseIcon, ProhibitIcon } from '@phosphor-icons/react'
import { coverageFrom } from '../../features/run/coverage'
import type { LiveSource } from '../../features/run/derive'
import { formatPercent, NOT_PROVIDED } from '../../features/run/format'
import {
  ACCESS_LIMITATION_LABELS,
  DISCOVERY_METHOD_LABELS,
  ENTITY_STATUS_LABELS,
  labelOf,
  OFFICIALITY_LABELS,
  SOURCE_STATUS_LABELS,
  SOURCE_TYPE_LABELS,
} from '../../features/run/labels'
import type { SourceRegistry } from '../../types/generated'
import { Badge, type BadgeTone } from '../ui/Badge'
import { EmptyState } from '../ui/EmptyState'
import { ErrorState } from '../ui/ErrorState'
import { Skeleton } from '../ui/Skeleton'
import { CoverageBar } from './CoverageBar'

type RegistrySource = SourceRegistry['sources'][number]

/** Source affichée : issue du registre (fait foi) ou, en direct, d'un événement `source_discovered`. */
interface SourceView {
  key: string
  name: string
  domain: string | undefined
  sourceType: string | undefined
  status: string | undefined
  officiality: string | undefined
  discoveryMethod: string | undefined
  discoveryQuery: string | null | undefined
  relevance: number | null | undefined
  reason: string | undefined
  accessLimitations: string[]
  openData: RegistrySource['open_data'] | undefined
}

function fromRegistry(source: RegistrySource): SourceView {
  return {
    key: source.source_id,
    name: source.display_name ?? source.domain,
    domain: source.domain,
    sourceType: source.source_type,
    status: source.status,
    officiality: source.officiality,
    discoveryMethod: source.discovery_method,
    discoveryQuery: source.discovery_query,
    relevance: source.relevance,
    reason: source.relevance_reason,
    accessLimitations: (source.access_limitations ?? []).filter((limit) => limit !== 'none_observed'),
    openData: source.open_data,
  }
}

function fromLive(source: LiveSource): SourceView {
  return {
    key: source.key,
    name: source.displayName ?? source.domain ?? source.url ?? NOT_PROVIDED,
    domain: source.domain,
    sourceType: source.sourceType,
    status: source.status,
    officiality: source.officiality,
    discoveryMethod: source.discoveryMethod,
    discoveryQuery: undefined,
    relevance: source.relevance,
    reason: source.reason,
    accessLimitations: [],
    openData: undefined,
  }
}

/** Registre d'abord ; les sources vues en direct mais pas encore dans le registre sont ajoutées. */
function mergeSources(registry: SourceRegistry | undefined, live: readonly LiveSource[]): SourceView[] {
  const views = (registry?.sources ?? []).map(fromRegistry)
  const known = new Set(views.map((view) => view.key))
  for (const source of live) if (!known.has(source.sourceId ?? source.key)) views.push(fromLive(source))
  return views
}

const STATUS_TONES: Partial<Record<string, BadgeTone>> = {
  crawled: 'ok',
  partially_crawled: 'ok',
  failed: 'danger',
  blocked: 'danger',
  rejected: 'danger',
  qualified: 'accent',
}

export interface SourcesPanelProps {
  registry: SourceRegistry | undefined
  /** Le registre est en cours de chargement. */
  loading?: boolean
  error?: unknown
  onRetry?: () => void
  liveSources: readonly LiveSource[]
}

/** Colonne « Sources & couverture ». */
export function SourcesPanel({ registry, loading = false, error, onRetry, liveSources }: SourcesPanelProps) {
  const sources = mergeSources(registry, liveSources)
  if (error && sources.length === 0) return <ErrorState error={error} onRetry={onRetry} />
  if (sources.length === 0) {
    return loading ? (
      <Skeleton lines={5} label="Chargement des sources…" />
    ) : (
      <EmptyState title="Aucune source pour l’instant" description="Les sources apparaissent ici au fil de la découverte." />
    )
  }

  const kept = sources.filter((source) => source.status !== 'rejected')
  const rejected = sources.filter((source) => source.status === 'rejected')
  const groups = new Map<string, SourceView[]>()
  for (const type of Object.keys(SOURCE_TYPE_LABELS)) groups.set(type, [])
  for (const source of kept) {
    const type = source.sourceType ?? 'unknown'
    groups.set(type, [...(groups.get(type) ?? []), source])
  }

  return (
    <div className="flex flex-col gap-5">
      <EntityResolution registry={registry} />
      <CoverageBar coverage={coverageFrom(registry, liveSources)} />
      {error !== undefined && error !== null && <ErrorState title="Registre des sources indisponible" error={error} onRetry={onRetry} />}

      {[...groups.entries()]
        .filter(([, items]) => items.length > 0)
        .map(([type, items]) => (
          <section key={type} aria-label={labelOf(SOURCE_TYPE_LABELS, type) ?? type}>
            <h3 className="mb-1 flex items-center gap-2 font-sans text-2xs font-medium tracking-wide text-ink-faint uppercase">
              {type === 'unknown' ? `Type ${NOT_PROVIDED}` : labelOf(SOURCE_TYPE_LABELS, type)}
              <span className="font-mono">{items.length}</span>
            </h3>
            <ul className="flex flex-col divide-y divide-line">
              {items.map((source) => (
                <SourceRow key={source.key} source={source} />
              ))}
            </ul>
          </section>
        ))}

      {rejected.length > 0 && (
        <details className="group rounded-md border border-line bg-paper" data-testid="rejected-sources">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium text-ink">
            <CaretRightIcon aria-hidden="true" size={14} weight="bold" className="transition-transform group-open:rotate-90" />
            <ProhibitIcon aria-hidden="true" size={16} weight="bold" className="text-danger" />
            Sources rejetées ({rejected.length})
            <span className="truncate font-normal text-ink-muted">— {rejected.map((source) => source.domain ?? source.name).join(', ')}</span>
          </summary>
          <ul className="flex flex-col divide-y divide-line border-t border-line px-3">
            {rejected.map((source) => (
              <SourceRow key={source.key} source={source} />
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

function EntityResolution({ registry }: { registry: SourceRegistry | undefined }) {
  if (!registry) {
    return <p className="text-sm text-ink-muted">Résolution de l’entité : en cours (registre des sources pas encore produit).</p>
  }
  const entity = registry.entity_resolution
  const homonyms = entity.homonyms ?? []
  return (
    <div className="flex flex-col gap-1.5 border-b border-line pb-4">
      <p className="text-2xs font-medium tracking-wide text-ink-faint uppercase">Entité retenue</p>
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-display text-xl font-semibold text-ink">{entity.primary_name}</span>
        <Badge tone={entity.status === 'confirmed' ? 'ok' : entity.status === 'probable' ? 'accent' : 'danger'}>
          {labelOf(ENTITY_STATUS_LABELS, entity.status)}
        </Badge>
      </p>
      {entity.aliases && entity.aliases.length > 0 && <p className="text-sm text-ink-muted">Aussi appelée : {entity.aliases.join(', ')}</p>}
      {homonyms.length > 0 && (
        <div className="text-sm">
          <p className="text-ink-muted">Homonymes écartés :</p>
          <ul className="ml-4 list-disc">
            {homonyms.map((homonym) => (
              <li key={`${homonym.label}-${homonym.url ?? ''}`}>
                <span className="font-medium text-ink">{homonym.label}</span> — motif : {homonym.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function SourceRow({ source }: { source: SourceView }) {
  const rejected = source.status === 'rejected'
  return (
    <li className="flex flex-col gap-1 py-2.5" data-status={source.status}>
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-ink">{source.name}</span>
        {source.domain && source.domain !== source.name && <span className="font-mono text-2xs text-ink-muted">{source.domain}</span>}
        <Badge tone={STATUS_TONES[source.status ?? ''] ?? 'neutral'}>{labelOf(SOURCE_STATUS_LABELS, source.status) ?? `statut ${NOT_PROVIDED}`}</Badge>
        {source.sourceType === 'open_data' && (
          <Badge tone="ok" icon={<DatabaseIcon size={12} weight="bold" />}>
            Données ouvertes
          </Badge>
        )}
      </p>
      <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-2xs text-ink-muted">
        <span>{labelOf(OFFICIALITY_LABELS, source.officiality) ?? `officialité ${NOT_PROVIDED}`}</span>
        <span>
          trouvée via {labelOf(DISCOVERY_METHOD_LABELS, source.discoveryMethod) ?? NOT_PROVIDED}
          {source.discoveryQuery && <span className="font-mono"> « {source.discoveryQuery} »</span>}
        </span>
        <span>pertinence {formatPercent(source.relevance)}</span>
      </p>
      {source.reason && (
        <p className={rejected ? 'text-sm text-ink' : 'text-2xs text-ink-muted'}>
          {rejected ? <strong className="font-semibold">Motif du rejet : </strong> : null}
          {source.reason}
        </p>
      )}
      {source.accessLimitations.length > 0 && (
        <p className="flex flex-wrap gap-1.5">
          {source.accessLimitations.map((limit) => (
            <Badge key={limit} tone="danger">
              {labelOf(ACCESS_LIMITATION_LABELS, limit)}
            </Badge>
          ))}
        </p>
      )}
      {source.openData && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 rounded-sm border border-line bg-paper px-2.5 py-1.5 text-2xs">
          <dt className="text-ink-faint">Portail</dt>
          <dd className="text-ink">{source.openData.portal}</dd>
          <dt className="text-ink-faint">Jeu de données</dt>
          <dd className="text-ink">
            {source.openData.dataset_title ?? NOT_PROVIDED} <span className="font-mono text-ink-muted">({source.openData.dataset_id})</span>
          </dd>
          <dt className="text-ink-faint">Licence</dt>
          <dd className="text-ink">{source.openData.license ?? NOT_PROVIDED}</dd>
        </dl>
      )}
    </li>
  )
}
