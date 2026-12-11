import { FlaskIcon } from '@phosphor-icons/react'
import { Button } from './ui/Button'

/** Bandeau visible dès que les données affichées viennent des fixtures (schemas/examples/valid). */
export function SampleDataBanner({ onUseApi }: { onUseApi?: () => void }) {
  return (
    <div
      role="note"
      aria-label="Données d'exemple"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-origin-inferred/40 bg-origin-inferred-soft px-6 py-2 text-origin-inferred"
    >
      <p className="flex items-center gap-2 text-sm">
        <FlaskIcon aria-hidden="true" size={20} weight="bold" />
        <strong className="font-semibold">Données d'exemple</strong>
        <span className="text-ink-muted">— issues de schemas/examples/valid, pas d’une génération réelle.</span>
      </p>
      {onUseApi && (
        <Button size="sm" variant="ghost" onClick={onUseApi} className="text-origin-inferred underline underline-offset-2">
          Passer sur l'API
        </Button>
      )}
    </div>
  )
}
