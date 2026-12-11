import {
  ArrowDownIcon,
  ArrowsClockwiseIcon,
  CheckCircleIcon,
  CoinsIcon,
  EyeIcon,
  FileTextIcon,
  FlagCheckeredIcon,
  HandIcon,
  LightbulbIcon,
  ListChecksIcon,
  MagnifyingGlassIcon,
  PackageIcon,
  PlayIcon,
  SealCheckIcon,
  WarningIcon,
  WarningOctagonIcon,
  XCircleIcon,
  type Icon,
} from '@phosphor-icons/react'
import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ConnectionStatus } from '../../api/events'
import { EVENT_TYPE_LABELS } from '../../features/run/labels'
import { formatClock } from '../../features/run/format'
import type { WorkflowEvent } from '../../types/generated'
import { Button } from '../ui/Button'
import { cn } from '../ui/cn'
import { EmptyState } from '../ui/EmptyState'
import { ErrorState } from '../ui/ErrorState'
import { Skeleton } from '../ui/Skeleton'
import { EvidenceLink } from './EvidenceLink'

type EventType = WorkflowEvent['type']

const ICONS: Record<EventType, Icon> = {
  run_started: PlayIcon,
  node_started: ArrowsClockwiseIcon,
  node_completed: CheckCircleIcon,
  node_failed: XCircleIcon,
  source_discovered: MagnifyingGlassIcon,
  document_stored: FileTextIcon,
  facts_extracted: ListChecksIcon,
  artifact_created: PackageIcon,
  decision_explained: LightbulbIcon,
  review_required: HandIcon,
  review_resolved: SealCheckIcon,
  sync_operation: ArrowsClockwiseIcon,
  preview_updated: EyeIcon,
  cost_update: CoinsIcon,
  warning: WarningIcon,
  run_completed: FlagCheckeredIcon,
  run_failed: WarningOctagonIcon,
}

/** Types mis en avant pour le jury (bordure + libellé en gras). */
const HIGHLIGHT: Partial<Record<EventType, string>> = {
  decision_explained: 'border-l-accent bg-accent-soft/40',
  review_required: 'border-l-origin-user bg-origin-user-soft/50',
  warning: 'border-l-origin-inferred bg-origin-inferred-soft/50',
  run_failed: 'border-l-danger bg-danger-soft/60',
}

export type FeedFilter = 'all' | 'decisions' | 'warnings'

const FILTERS: Record<FeedFilter, { label: string; types: ReadonlySet<EventType> | null }> = {
  all: { label: 'Tout', types: null },
  decisions: { label: 'Décisions', types: new Set(['decision_explained', 'review_required', 'review_resolved']) },
  warnings: { label: 'Avertissements', types: new Set(['warning', 'node_failed', 'run_failed']) },
}

/** Événements annoncés aux lecteurs d'écran (résumé unique, pas chaque ligne). */
const ANNOUNCED: ReadonlySet<EventType> = new Set(['decision_explained', 'review_required', 'review_resolved', 'warning', 'run_completed', 'run_failed'])

const FOLLOW_THRESHOLD_PX = 32

export interface DecisionsFeedProps {
  events: readonly WorkflowEvent[]
  status: ConnectionStatus
  error?: string | null
}

/** Fil chronologique des événements du run (colonne « Décisions »). */
export function DecisionsFeed({ events, status, error }: DecisionsFeedProps) {
  const [filter, setFilter] = useState<FeedFilter>('all')
  const [following, setFollowing] = useState(true)
  const listRef = useRef<HTMLOListElement>(null)

  const visible = useMemo(() => {
    const types = FILTERS[filter].types
    return types ? events.filter((event) => types.has(event.type)) : events
  }, [events, filter])

  const lastAnnounced = useMemo(() => {
    for (let i = events.length - 1; i >= 0; i -= 1) if (ANNOUNCED.has(events[i].type)) return events[i]
    return null
  }, [events])

  // défilement automatique vers le dernier événement, tant que l'utilisateur n'est pas remonté
  useLayoutEffect(() => {
    const list = listRef.current
    if (following && list) list.scrollTop = list.scrollHeight
  }, [visible, following])

  const onScroll = () => {
    const list = listRef.current
    if (!list) return
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight <= FOLLOW_THRESHOLD_PX
    setFollowing(atBottom)
  }

  const backToLive = () => {
    setFollowing(true)
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }

  if (error && events.length === 0) return <ErrorState title="Flux d’événements indisponible" error={new Error(error)} />
  if (events.length === 0) {
    return status === 'connecting' || status === 'reconnecting' ? (
      <Skeleton lines={5} label="Connexion au flux de la génération…" />
    ) : (
      <EmptyState title="Aucun événement" description="Le flux des décisions de la génération s’affichera ici." />
    )
  }

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Filtrer le fil" className="inline-flex rounded-md border border-line bg-sunken p-0.5">
          {(Object.keys(FILTERS) as FeedFilter[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={cn(
                'rounded-sm px-2.5 py-1 text-sm font-medium transition-colors',
                filter === key ? 'bg-surface text-ink shadow-card' : 'text-ink-muted hover:text-ink',
              )}
            >
              {FILTERS[key].label}
            </button>
          ))}
        </div>
        <span className="text-2xs text-ink-faint">
          {visible.length} / {events.length} événements
        </span>
      </div>

      {error && <ErrorState title="Flux interrompu" error={new Error(error)} />}

      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {lastAnnounced ? `${EVENT_TYPE_LABELS[lastAnnounced.type]} : ${lastAnnounced.message}` : ''}
      </p>

      <div className="relative">
        <ol
          ref={listRef}
          onScroll={onScroll}
          tabIndex={0}
          aria-label="Événements de la génération"
          className="flex max-h-[min(62vh,52rem)] flex-col gap-1 overflow-y-auto pr-1"
        >
          {visible.map((event) => (
            <EventRow key={event.seq} event={event} />
          ))}
          {visible.length === 0 && <li className="py-4 text-sm text-ink-muted">Aucun événement pour ce filtre.</li>}
        </ol>
        {!following && (
          <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center">
            <Button size="sm" variant="primary" className="pointer-events-auto shadow-pop" icon={<ArrowDownIcon size={16} weight="bold" />} onClick={backToLive}>
              Revenir au direct
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

/** Une ligne par événement ; mémoïsée : l'arrivée d'un événement ne re-rend que la nouvelle ligne. */
const EventRow = memo(function EventRow({ event }: { event: WorkflowEvent }) {
  const IconComponent = ICONS[event.type] ?? FileTextIcon
  const highlight = HIGHLIGHT[event.type]
  return (
    <li
      data-type={event.type}
      className={cn('flex gap-3 rounded-sm border-l-2 px-2.5 py-2', highlight ?? 'border-l-transparent')}
    >
      <IconComponent aria-hidden="true" size={20} weight={highlight ? 'fill' : 'regular'} className="mt-0.5 shrink-0 text-ink-muted" />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="flex flex-wrap items-baseline gap-x-2 text-2xs text-ink-faint">
          <time dateTime={event.ts} className="font-mono">
            {formatClock(event.ts)}
          </time>
          <span className={cn('font-medium', highlight ? 'text-ink' : 'text-ink-muted')}>{EVENT_TYPE_LABELS[event.type] ?? event.type}</span>
          <span className="font-mono">{event.node}</span>
        </p>
        <p className={cn('text-ink', highlight && 'font-medium')}>{event.message}</p>
        {event.artifact_ref && (
          <p>
            <EvidenceLink artifactRef={event.artifact_ref} />
          </p>
        )}
      </div>
    </li>
  )
})
