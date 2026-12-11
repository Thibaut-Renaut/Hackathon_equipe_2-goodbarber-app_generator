import { cloneElement, useId, useState, type ReactElement, type ReactNode } from 'react'
import { cn } from './cn'

export interface TooltipProps {
  content: ReactNode
  /** Élément déclencheur, focalisable (le tooltip s'ouvre au survol et au focus clavier). */
  children: ReactElement<{ 'aria-describedby'?: string }>
  side?: 'top' | 'bottom'
}

/**
 * Tooltip simple : survol + focus, Échap pour fermer. Le texte est relié au déclencheur par
 * aria-describedby (lu par les lecteurs d'écran même fermé).
 */
export function Tooltip({ content, children, side = 'top' }: TooltipProps) {
  const id = useId()
  const [open, setOpen] = useState(false)
  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setOpen(false)
      }}
    >
      {cloneElement(children, { 'aria-describedby': id })}
      <span
        id={id}
        role="tooltip"
        hidden={!open}
        className={cn(
          'absolute left-1/2 z-20 w-max max-w-72 -translate-x-1/2 rounded-md bg-ink px-2.5 py-1.5 text-2xs font-normal text-paper shadow-pop',
          side === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
        )}
      >
        {content}
      </span>
    </span>
  )
}
