import { CheckCircleIcon, CircleNotchIcon, GearSixIcon, HandIcon, HourglassIcon, MinusCircleIcon, PauseCircleIcon, XCircleIcon, type Icon } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import type { ConnectionStatus } from '../../api/events'
import type { DerivedRunState, HumanIntervention, RunStatus, RunStep, StepStatus, TimelineItem } from '../../features/run/derive'
import { formatClock, formatCount, formatDuration, formatUsd } from '../../features/run/format'
import { STEP_STATUS_LABELS } from '../../features/run/labels'
import { Badge, type BadgeTone } from '../ui/Badge'
import { cn } from '../ui/cn'
import { EmptyState } from '../ui/EmptyState'
import { Skeleton } from '../ui/Skeleton'

const STEP_ICONS: Record<StepStatus, Icon> = {
  running: CircleNotchIcon,
  completed: CheckCircleIcon,
  failed: XCircleIcon,
  interrupted: PauseCircleIcon,
  skipped: MinusCircleIcon,
}

const RUN_STATUS: Record<RunStatus, { label: string; tone: BadgeTone }> = {
  idle: { label: 'pas encore démarré', tone: 'neutral' },
  running: { label: 'en cours', tone: 'accent' },
  waiting_human: { label: 'en attente de validation', tone: 'accent' },
  completed: { label: 'terminé', tone: 'ok' },
  failed: { label: 'en échec', tone: 'danger' },
}

export interface RunTimelineProps {
  run: DerivedRunState
  status: ConnectionStatus
}

/**
 * Frise du run : étapes automatiques et interventions humaines dans l'ordre d'exécution.
 * Les deux sortes se distinguent par la forme (rectangle / pastille à bord pointillé), l'icône et le libellé,
 * pas seulement par la couleur. Survol ou focus clavier d'une étape : son détail s'affiche sous la frise
 * (un tooltip serait coupé par le défilement horizontal) ; sinon le détail de l'étape en cours.
 */
export function RunTimeline({ run, status }: RunTimelineProps) {
  const currentRef = useRef<HTMLDivElement>(null)
  const [inspectedKey, setInspectedKey] = useState<string | null>(null)
  const current = run.timeline.findLast((item) => (item.kind === 'auto' ? item.status === 'running' : item.status === 'waiting'))

  useEffect(() => {
    currentRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [current])

  const inspected = run.timeline.find((item) => itemKey(item) === inspectedKey) ?? current ?? run.timeline.at(-1)
  const inspect = (item: TimelineItem) => ({
    onMouseEnter: () => setInspectedKey(itemKey(item)),
    onFocus: () => setInspectedKey(itemKey(item)),
  })
  const runStatus = RUN_STATUS[run.status]
  return (
    <section aria-labelledby="run-timeline-title" className="flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-surface px-5 py-4 shadow-card">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="run-timeline-title" className="text-xl text-ink">
            Déroulé de la génération
          </h2>
          <Badge tone={runStatus.tone}>{runStatus.label}</Badge>
        </div>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-3.5 w-5 rounded-sm border border-line-strong bg-sunken" />
            Étape automatique
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-3.5 w-5 rounded-full border-2 border-dashed border-origin-user bg-origin-user-soft" />
            Intervention humaine
          </span>
        </p>
      </header>

      {run.timeline.length === 0 ? (
        status === 'connecting' || status === 'reconnecting' ? (
          <Skeleton lines={2} label="Connexion au flux de la génération…" />
        ) : (
          <EmptyState title="Aucune étape pour l’instant" description="Les étapes de la génération s’afficheront ici dès son démarrage." />
        )
      ) : (
        <>
          <ol aria-label="Étapes de la génération" className="flex items-stretch gap-2 overflow-x-auto px-1 pt-1 pb-2" onMouseLeave={() => setInspectedKey(null)}>
            {run.timeline.map((item, index) => (
              <li key={itemKey(item)} className="flex shrink-0 items-center gap-2">
                {index > 0 && <span aria-hidden="true" className="h-px w-3 bg-line-strong" />}
                {item.kind === 'auto' ? (
                  <StepItem step={item} current={item === current} itemRef={item === current ? currentRef : undefined} handlers={inspect(item)} />
                ) : (
                  <HumanItem intervention={item} current={item === current} itemRef={item === current ? currentRef : undefined} handlers={inspect(item)} />
                )}
              </li>
            ))}
          </ol>
          {inspected && (
            <div data-testid="timeline-detail" className="rounded-md border border-line bg-paper px-4 py-2.5 text-sm text-ink-muted">
              {inspected.kind === 'auto' ? <StepDetail step={inspected} /> : <HumanDetail intervention={inspected} />}
            </div>
          )}
        </>
      )}
    </section>
  )
}

function itemKey(item: TimelineItem): string {
  return `${item.kind}-${item.seq}`
}

interface ItemProps {
  current: boolean
  itemRef?: Ref<HTMLDivElement>
  handlers: { onMouseEnter: () => void; onFocus: () => void }
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="inline-flex gap-1">
      <span className="text-ink-faint">{label}</span>
      <span className="text-ink">{children}</span>
    </span>
  )
}

function StepDetail({ step }: { step: RunStep }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
      <span className="font-medium text-ink">
        Étape automatique · <span className="font-mono">{step.node}</span>
      </span>
      <DetailRow label="Statut">{STEP_STATUS_LABELS[step.status]}</DetailRow>
      <DetailRow label="Début">{formatClock(step.startedAt)}</DetailRow>
      <DetailRow label="Durée">{formatDuration(step.durationMs)}</DetailRow>
      <DetailRow label="Appels LLM">{formatCount(step.llmCalls)}</DetailRow>
      <DetailRow label="Coût">{formatUsd(step.costUsd)}</DetailRow>
      <span className="text-2xs">{step.source === 'metrics' ? 'valeurs finales (run-metrics)' : 'valeurs provisoires (événements)'}</span>
    </p>
  )
}

function HumanDetail({ intervention }: { intervention: HumanIntervention }) {
  const waiting = intervention.status === 'waiting'
  return (
    <p className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
      <span className="font-medium text-ink">
        Intervention humaine · <span className="font-mono">{intervention.node}</span>
      </span>
      <span className="text-ink">{intervention.message}</span>
      <DetailRow label="Demandée à">{formatClock(intervention.requestedAt)}</DetailRow>
      <DetailRow label="Résolue à">{waiting ? '—' : formatClock(intervention.resolvedAt)}</DetailRow>
      <DetailRow label="Attente">{waiting ? 'en cours' : formatDuration(intervention.waitMs)}</DetailRow>
      {intervention.decision && <DetailRow label="Décision">{intervention.decision}</DetailRow>}
    </p>
  )
}

function StepItem({ step, current, itemRef, handlers }: ItemProps & { step: RunStep }) {
  const StatusIcon = STEP_ICONS[step.status]
  return (
      <div
        ref={itemRef}
        tabIndex={0}
        {...handlers}
        data-kind="auto"
        data-status={step.status}
        aria-current={current ? 'step' : undefined}
        className={cn(
          'flex min-w-36 flex-col gap-1 rounded-sm border bg-sunken px-3 py-2 text-sm',
          current ? 'border-accent ring-2 ring-accent/40' : 'border-line-strong',
          step.status === 'failed' && 'border-danger bg-danger-soft',
        )}
      >
        <span className="flex items-center gap-1.5 text-2xs font-medium tracking-wide text-ink-faint uppercase">
          <GearSixIcon aria-hidden="true" size={14} weight="bold" />
          Auto
        </span>
        <span className="font-mono text-sm font-medium text-ink">{step.node}</span>
        <span className="flex items-center gap-1.5 text-2xs text-ink-muted">
          <StatusIcon aria-hidden="true" size={14} weight="bold" className={cn(step.status === 'running' && 'motion-safe:animate-spin')} />
          {STEP_STATUS_LABELS[step.status]} · {formatDuration(step.durationMs)}
        </span>
      </div>
  )
}

function HumanItem({ intervention, current, itemRef, handlers }: ItemProps & { intervention: HumanIntervention }) {
  const waiting = intervention.status === 'waiting'
  const statusLabel = waiting ? 'en attente' : 'validée'
  return (
      <div
        ref={itemRef}
        tabIndex={0}
        {...handlers}
        data-kind="human"
        data-status={intervention.status}
        aria-current={current ? 'step' : undefined}
        className={cn(
          'flex min-w-40 flex-col gap-1 rounded-2xl border-2 border-dashed border-origin-user bg-origin-user-soft px-4 py-2 text-sm text-origin-user',
          current && 'ring-2 ring-origin-user/40',
        )}
      >
        <span className="flex items-center gap-1.5 text-2xs font-semibold tracking-wide uppercase">
          <HandIcon aria-hidden="true" size={14} weight="fill" />
          Humain
        </span>
        <span className="font-medium text-ink">Validation · {intervention.node}</span>
        <span className="flex items-center gap-1.5 text-2xs">
          {waiting ? <HourglassIcon aria-hidden="true" size={14} weight="bold" /> : <CheckCircleIcon aria-hidden="true" size={14} weight="bold" />}
          {waiting ? `en attente depuis ${formatClock(intervention.requestedAt)}` : `${statusLabel} · attente ${formatDuration(intervention.waitMs)}`}
        </span>
      </div>
  )
}
