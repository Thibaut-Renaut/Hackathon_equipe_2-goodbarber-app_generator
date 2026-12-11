import { InfoIcon, WarningCircleIcon, WarningIcon, type Icon } from '@phosphor-icons/react'
import type { AppProblem, ProblemSeverity } from '../../features/blueprint/problems'
import { cn } from '../ui/cn'

const SEVERITY: Record<ProblemSeverity, { label: string; icon: Icon; className: string }> = {
  error: { label: 'Écart', icon: WarningCircleIcon, className: 'text-danger' },
  warning: { label: 'Attention', icon: WarningIcon, className: 'text-origin-inferred' },
  info: { label: 'Info', icon: InfoIcon, className: 'text-ink-muted' },
}

/** Liste des écarts trouvés en assemblant l'aperçu (sous le téléphone). */
export function PhoneProblems({ problems }: { problems: AppProblem[] }) {
  return (
    <section aria-labelledby="phone-problems-title" className="rounded-md border border-line bg-paper px-4 py-3">
      <h3 id="phone-problems-title" className="font-sans text-sm font-semibold text-ink">
        Écarts de l’aperçu ({problems.length})
      </h3>
      {problems.length === 0 ? (
        <p className="mt-1 text-sm text-ink-muted">Toutes les références du blueprint sont résolues.</p>
      ) : (
        <ul data-testid="phone-problems" className="mt-2 flex flex-col gap-1.5">
          {problems.map((problem, index) => {
            const meta = SEVERITY[problem.severity]
            const Icon = meta.icon
            return (
              <li key={index} data-problem={problem.code} className="flex items-start gap-2 text-sm">
                <Icon aria-hidden="true" size={16} weight="bold" className={cn('mt-0.5 shrink-0', meta.className)} />
                <span>
                  <span className="sr-only">{meta.label} : </span>
                  {problem.message}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
