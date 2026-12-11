import { CircleHalfIcon } from '@phosphor-icons/react'
import { WCAG_AA, type ContrastCheck } from '../../features/blueprint/contrast'

const ratio = (value: number) => `${value.toLocaleString('fr-FR', { maximumFractionDigits: 2 })}:1`

/** Indicateur discret « contraste insuffisant » (sous AA, 4,5:1), avec les valeurs ; rien si tout passe. */
export function ContrastIndicator({ checks }: { checks: ContrastCheck[] }) {
  const failing = checks.filter((check) => !check.passesAA)
  if (failing.length === 0) return null
  return (
    <div role="note" aria-label="Contraste insuffisant" data-testid="contrast-warning" className="rounded-md border border-origin-inferred/40 bg-origin-inferred-soft px-3 py-2 text-2xs text-ink">
      <p className="flex items-center gap-1.5 font-semibold text-origin-inferred">
        <CircleHalfIcon aria-hidden="true" size={14} weight="bold" />
        Contraste insuffisant (seuil AA {ratio(WCAG_AA)})
      </p>
      <ul className="mt-1 flex flex-col gap-0.5">
        {failing.map((check) => (
          <li key={check.label} className="flex flex-wrap items-center gap-x-2">
            <span>{check.label} :</span>
            <span className="font-mono">{ratio(check.ratio)}</span>
            <span className="inline-flex items-center gap-1 font-mono text-ink-muted">
              <span aria-hidden="true" className="inline-block size-3 rounded-sm border border-line-strong" style={{ background: check.foreground }} />
              {check.foreground} sur
              <span aria-hidden="true" className="inline-block size-3 rounded-sm border border-line-strong" style={{ background: check.background }} />
              {check.background}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
