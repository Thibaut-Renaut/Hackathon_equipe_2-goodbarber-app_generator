import { cn } from './cn'

/** Bloc de chargement. `lines` > 1 : paragraphe de lignes de largeurs variées. */
export function Skeleton({ lines = 1, className, label = 'Chargement…' }: { lines?: number; className?: string; label?: string }) {
  const widths = ['w-full', 'w-11/12', 'w-4/5', 'w-2/3', 'w-3/4']
  return (
    <div role="status" aria-live="polite" className={cn('flex flex-col gap-2', className)}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} aria-hidden="true" className={cn('skeleton h-4', widths[i % widths.length])} />
      ))}
    </div>
  )
}
