import { WarningOctagonIcon } from '@phosphor-icons/react'
import { ApiError } from '../../api/client'
import { Button } from './Button'
import { cn } from './cn'

export interface ErrorStateProps {
  title?: string
  error: unknown
  onRetry?: () => void
  className?: string
}

/** Affiche une erreur normalisée (code agent-result) sans jamais exposer de détail technique brut. */
export function ErrorState({ title = 'Impossible de charger ces données', error, onRetry, className }: ErrorStateProps) {
  const message = error instanceof Error ? error.message : 'Erreur inconnue'
  const code = error instanceof ApiError ? error.code : null
  return (
    <div role="alert" className={cn('flex flex-col items-start gap-2 rounded-md border border-danger/40 bg-danger-soft px-5 py-4', className)}>
      <p className="flex items-center gap-2 font-semibold text-danger">
        <WarningOctagonIcon aria-hidden="true" size={20} weight="bold" />
        {title}
      </p>
      <p className="text-sm text-ink">{message}</p>
      {code && <p className="font-mono text-2xs text-ink-muted">code : {code}</p>}
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          Réessayer
        </Button>
      )}
    </div>
  )
}
