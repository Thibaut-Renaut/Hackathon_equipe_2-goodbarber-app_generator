import { CaretDownIcon, CaretUpIcon, CoinsIcon, GearSixIcon, HandIcon, TimerIcon } from '@phosphor-icons/react'
import { useId, useState, type ReactNode } from 'react'
import type { DerivedRunState } from '../../features/run/derive'
import { runFigures } from '../../features/run/figures'
import { formatDuration, formatUsd } from '../../features/run/format'
import type { RunMetrics } from '../../types/generated'
import { Button } from '../ui/Button'

/**
 * Version compacte (tablette < 1024 px, et écran de projection ≥ 1600 px depuis P10D) de la frise et de la carte temps et coût : une ligne (étape en cours,
 * durée, coût), dépliable pour retrouver les deux composants complets.
 */
export function RunSummaryBar({ run, metrics, children }: { run: DerivedRunState; metrics: RunMetrics | undefined; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const figures = runFigures(run, metrics)
  const current = run.timeline.findLast((item) => (item.kind === 'auto' ? item.status === 'running' : item.status === 'waiting'))
  const step =
    current?.kind === 'human'
      ? { icon: <HandIcon size={16} weight="fill" />, text: `validation · ${current.node}` }
      : current
        ? { icon: <GearSixIcon size={16} weight="bold" />, text: current.node }
        : { icon: <GearSixIcon size={16} weight="bold" />, text: run.status === 'completed' ? 'génération terminée' : run.status === 'failed' ? 'génération en échec' : run.status === 'idle' ? 'pas encore démarré' : '—' }
  return (
    <section aria-label="Résumé de la génération" className="rounded-lg border border-line bg-surface shadow-card">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-4 py-2.5 text-sm">
        <span className="flex min-w-0 items-center gap-1.5">
          <span aria-hidden="true" className="text-ink-faint">{step.icon}</span>
          <span className="text-ink-faint">Étape :</span>
          <span className="truncate font-mono text-ink" data-testid="summary-step">{step.text}</span>
        </span>
        <span className="flex items-center gap-1.5">
          <TimerIcon aria-hidden="true" size={16} className="text-ink-faint" />
          <span className="text-ink-faint">Durée :</span>
          <span className="tabular-nums">{formatDuration(figures.durationMs)}</span>
        </span>
        <span className="flex items-center gap-1.5">
          <CoinsIcon aria-hidden="true" size={16} className="text-ink-faint" />
          <span className="text-ink-faint">Coût :</span>
          <span className="tabular-nums" data-testid="summary-cost">{formatUsd(figures.costUsd)}</span>
          <span className="text-2xs text-ink-faint">{metrics ? '(final)' : '(provisoire)'}</span>
        </span>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto"
          aria-expanded={open}
          aria-controls={panelId}
          icon={open ? <CaretUpIcon size={14} weight="bold" /> : <CaretDownIcon size={14} weight="bold" />}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? 'Masquer le détail' : 'Détail de la génération'}
        </Button>
      </div>
      {open && (
        <div id={panelId} className="flex flex-col gap-4 border-t border-line p-4">
          {children}
        </div>
      )}
    </section>
  )
}
