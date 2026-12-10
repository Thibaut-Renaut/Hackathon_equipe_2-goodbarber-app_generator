import { Tooltip } from './ui/Tooltip'
import { cn } from './ui/cn'
import { ORIGIN_META, type OriginValue } from './origin'

export interface OriginBadgeProps {
  origin: OriginValue
  /** Masque l'info-bulle (ex. dans une légende qui explique déjà chaque origine). */
  plain?: boolean
  className?: string
}

/**
 * Origine d'une information : icône + libellé court + couleur (jamais la couleur seule).
 * Nom accessible explicite (« Origine : Observé ») ; focalisable pour ouvrir l'explication au clavier.
 */
export function OriginBadge({ origin, plain = false, className }: OriginBadgeProps) {
  const meta = ORIGIN_META[origin]
  const Icon = meta.icon
  const badge = (
    <span
      role="img"
      aria-label={`Origine : ${meta.label}`}
      tabIndex={plain ? undefined : 0}
      data-origin={origin}
      className={cn(
        'inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-2xs font-semibold whitespace-nowrap',
        meta.className,
        className,
      )}
    >
      <Icon aria-hidden="true" size="1.1em" weight="bold" />
      {meta.label}
    </span>
  )
  return plain ? badge : <Tooltip content={meta.description}>{badge}</Tooltip>
}
