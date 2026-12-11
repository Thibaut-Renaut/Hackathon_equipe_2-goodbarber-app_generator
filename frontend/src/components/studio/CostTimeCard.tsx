import { CoinsIcon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import type { DerivedRunState } from '../../features/run/derive'
import { runFigures } from '../../features/run/figures'
import { formatCount, formatDuration, formatUsd, NOT_PROVIDED } from '../../features/run/format'
import type { RunMetrics } from '../../types/generated'
import { Badge } from '../ui/Badge'
import { EmptyState } from '../ui/EmptyState'

export interface CostTimeCardProps {
  run: DerivedRunState
  /** Artefact run-metrics : quand il est là, ses valeurs sont finales et font foi. */
  metrics: RunMetrics | undefined
}

/** Carte « temps et coût » : valeurs provisoires en direct, finales dès que run-metrics existe. */
export function CostTimeCard({ run, metrics }: CostTimeCardProps) {
  if (!metrics && run.status === 'idle') {
    return (
      <Shell final={false}>
        <EmptyState title="Pas encore de mesure" description="Le temps et le coût de la génération s’afficheront dès son démarrage." />
      </Shell>
    )
  }
  const figures = runFigures(run, metrics)
  // Le schéma n'a pas d'attente humaine totale : on somme les étapes. On signale tout écart avec durée − durée machine.
  const unexplainedWaitMs = metrics ? metrics.totals.duration_ms - metrics.totals.machine_duration_ms - (figures.humanWaitMs ?? 0) : 0

  return (
    <Shell final={Boolean(metrics)}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
        <Figure label="Durée totale">{formatDuration(figures.durationMs)}</Figure>
        <Figure label="Durée machine">{formatDuration(figures.machineMs)}</Figure>
        <Figure label="Attente humaine">
          {formatDuration(figures.humanWaitMs)}
          {figures.waitingCount > 0 && <span className="text-sm text-ink-muted"> + {figures.waitingCount} en cours</span>}
        </Figure>
        <Figure label="Interventions humaines">{formatCount(figures.interventions)}</Figure>
        <Figure label="Appels LLM">{formatCount(figures.llmCalls)}</Figure>
        <Figure label="Tokens (entrée / sortie)">
          {figures.inputTokens === undefined && figures.outputTokens === undefined
            ? NOT_PROVIDED
            : `${formatCount(figures.inputTokens)} / ${formatCount(figures.outputTokens)}`}
        </Figure>
        <Figure label="Coût total" wide>
          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="font-display text-2xl font-semibold" data-testid="cost-total">
              {formatUsd(figures.costUsd)}
            </span>
            {metrics && (
              <span className="text-2xs text-ink-faint">
                Tarifs : <span className="font-mono">{figures.pricingRef ?? NOT_PROVIDED}</span>
              </span>
            )}
          </span>
        </Figure>
      </dl>

      {unexplainedWaitMs > 0 && (
        <p className="mt-2.5 border-l-2 border-origin-inferred pl-3 text-2xs text-ink-muted">
          Durée totale − durée machine = {formatDuration(metrics!.totals.duration_ms - metrics!.totals.machine_duration_ms)}, mais les étapes de
          run-metrics ne comptent que {formatDuration(figures.humanWaitMs)} d’attente humaine.
        </p>
      )}

      {metrics && (
        <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-line pt-2.5 text-sm">
          <span className="text-2xs font-medium tracking-wide text-ink-faint uppercase">Répartition par poste</span>
          {figures.breakdown && Object.keys(figures.breakdown).length > 0 ? (
            <ul className="flex flex-wrap gap-x-4 gap-y-0.5">
              {Object.entries(figures.breakdown).map(([item, cost]) => (
                <li key={item} className="flex gap-1.5">
                  <span className="font-mono text-2xs text-ink-muted">{item}</span>
                  <span className="tabular-nums">{formatUsd(cost)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <span className="text-ink-muted">Aucune répartition fournie.</span>
          )}
        </div>
      )}
    </Shell>
  )
}

function Shell({ final, children }: { final: boolean; children: ReactNode }) {
  return (
    <section aria-labelledby="cost-time-title" className="flex flex-col rounded-lg border border-line bg-surface px-5 py-4 shadow-card">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="cost-time-title" className="flex items-center gap-2 text-xl text-ink">
          <CoinsIcon aria-hidden="true" size={20} />
          Temps et coût
        </h2>
        {final ? <Badge tone="ok">final · run-metrics</Badge> : <Badge>provisoire · en direct</Badge>}
      </header>
      {children}
    </section>
  )
}

function Figure({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? 'col-span-2' : undefined}>
      <dt className="text-2xs text-ink-faint">{label}</dt>
      <dd className="text-base text-ink tabular-nums">{children}</dd>
    </div>
  )
}
