import type { CoverageCounts } from '../../features/run/coverage'
import { labelOf, SOURCE_TYPE_LABELS } from '../../features/run/labels'
import { Badge } from '../ui/Badge'
import { cn } from '../ui/cn'

const SEGMENTS = [
  { key: 'crawled', label: 'collectées', className: 'bg-ok' },
  { key: 'failed', label: 'échouées', className: 'bg-danger' },
  { key: 'blocked', label: 'bloquées', className: 'bg-origin-inferred' },
  { key: 'rejected', label: 'rejetées', className: 'bg-line-strong' },
] as const

/** Barre de couverture : la barre est décorative, les valeurs sont données en texte juste dessous. */
export function CoverageBar({ coverage }: { coverage: CoverageCounts }) {
  const total = Math.max(coverage.discovered, 1)
  const rest = Math.max(coverage.discovered - SEGMENTS.reduce((sum, s) => sum + coverage[s.key], 0), 0)
  const stats: Array<{ label: string; value: number }> = [
    { label: 'découvertes', value: coverage.discovered },
    { label: 'qualifiées', value: coverage.qualified },
    ...SEGMENTS.map((s) => ({ label: s.label, value: coverage[s.key] })),
  ]
  return (
    <div className="flex flex-col gap-2" data-testid="coverage-bar">
      <div className="flex items-center justify-between gap-2">
        <p className="text-2xs font-medium tracking-wide text-ink-faint uppercase">Couverture</p>
        {coverage.provisional && <Badge>provisoire</Badge>}
      </div>
      <div aria-hidden="true" className="flex h-2.5 overflow-hidden rounded-sm bg-sunken">
        {SEGMENTS.map((s) => (
          <span key={s.key} className={cn('h-full', s.className)} style={{ width: `${(coverage[s.key] / total) * 100}%` }} />
        ))}
        {rest > 0 && <span className="h-full bg-accent/40" style={{ width: `${(rest / total) * 100}%` }} />}
      </div>
      <dl className="grid grid-cols-3 gap-x-3 gap-y-1 text-sm">
        {stats.map((stat) => (
          <div key={stat.label} className="flex items-baseline gap-1.5">
            <dd className="font-mono font-semibold text-ink tabular-nums">{stat.value}</dd>
            <dt className="text-ink-muted">{stat.label}</dt>
          </div>
        ))}
      </dl>
      {coverage.queriesRun !== undefined && <p className="text-2xs text-ink-faint">{coverage.queriesRun} requêtes de recherche lancées</p>}
      {coverage.missingTypes && coverage.missingTypes.length > 0 && (
        <p className="flex flex-wrap items-center gap-1.5 text-sm text-ink-muted">
          <span>Types de sources manquants :</span>
          {coverage.missingTypes.map((type) => (
            <Badge key={type} tone="danger">
              {labelOf(SOURCE_TYPE_LABELS, type)}
            </Badge>
          ))}
        </p>
      )}
    </div>
  )
}
