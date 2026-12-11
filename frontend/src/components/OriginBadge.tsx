import { Tooltip } from './ui/Tooltip'
import { cn } from './ui/cn'
import { ORIGIN_META, type OriginValue } from './origin'

export interface OriginBadgeProps {
  origin: OriginValue
  /** Masque l'info-bulle (ex. dans une légende qui explique déjà chaque origine). */
  plain?: boolean
  /** Version compacte (icône seule, libellé dans le nom accessible et l'info-bulle) : aperçu du téléphone. */
  compact?: boolean
  className?: string
  /** English label on the customer-facing generation page. */
  englishLabel?: string
}

/**
 * Origine d'une information : icône + libellé court + couleur (jamais la couleur seule).
 * Nom accessible explicite (« Origine : Observé ») ; focalisable pour ouvrir l'explication au clavier.
 */
export function OriginBadge({ origin, plain = false, compact = false, className, englishLabel }: OriginBadgeProps) {
  const meta = ORIGIN_META[origin]
  const Icon = meta.icon
  const badge = (
    <span
      role="img"
      aria-label={englishLabel ? `Origin: ${englishLabel}` : `Origine : ${meta.label}`}
      tabIndex={plain ? undefined : 0}
      data-origin={origin}
      className={cn(
        'inline-flex items-center gap-1 rounded-sm border text-2xs font-semibold whitespace-nowrap',
        compact ? 'p-0.5' : 'px-1.5 py-0.5',
        meta.className,
        className,
      )}
    >
      <Icon aria-hidden="true" size="1.1em" weight="bold" />
      {!compact && (englishLabel ?? meta.label)}
    </span>
  )
  const description = compact ? `${meta.label} : ${meta.description}` : meta.description
  return plain ? badge : <Tooltip content={description}>{badge}</Tooltip>
}
