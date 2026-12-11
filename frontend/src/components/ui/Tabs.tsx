import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from './cn'

export interface TabItem {
  id: string
  label: ReactNode
  content: ReactNode
  /**
   * Onglet indisponible : reste visible et lisible par les lecteurs d'écran (aria-disabled), mais ne
   * s'active ni au clic ni au clavier (les flèches le sautent).
   */
  disabled?: boolean
}

export interface TabsProps {
  /** Nom accessible de la liste d'onglets. */
  label: string
  items: TabItem[]
  value: string
  onValueChange: (id: string) => void
  className?: string
}

/** Onglets contrôlés (motif ARIA tabs) : flèches gauche/droite, Début/Fin, activation automatique ; onglets désactivés sautés. */
export function Tabs({ label, items, value, onValueChange, className }: TabsProps) {
  const baseId = useId()
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const activeIndex = Math.max(0, items.findIndex((item) => item.id === value))

  /** Premier onglet actif à partir de `index`, dans la direction `step` (±1). */
  const enabledFrom = (index: number, step: number) => {
    for (let i = 0; i < items.length; i += 1) {
      const candidate = (((index + i * step) % items.length) + items.length) % items.length
      if (!items[candidate].disabled) return candidate
    }
    return activeIndex
  }

  const focusTab = (index: number) => {
    onValueChange(items[index].id)
    refs.current[index]?.focus()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const keys: Record<string, [number, number]> = {
      ArrowRight: [activeIndex + 1, 1],
      ArrowLeft: [activeIndex - 1, -1],
      Home: [0, 1],
      End: [items.length - 1, -1],
    }
    if (event.key in keys) {
      event.preventDefault()
      const [start, step] = keys[event.key]
      focusTab(enabledFrom(start, step))
    }
  }

  const active = items[activeIndex]
  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex gap-1 border-b border-line">
        {items.map((item, index) => {
          const selected = index === activeIndex
          return (
            <button
              key={item.id}
              ref={(node) => {
                refs.current[index] = node
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${item.id}`}
              aria-selected={selected}
              aria-disabled={item.disabled || undefined}
              aria-controls={`${baseId}-panel-${item.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => {
                if (!item.disabled) onValueChange(item.id)
              }}
              className={cn(
                '-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                selected ? 'border-accent text-ink' : 'border-transparent text-ink-muted hover:text-ink',
                item.disabled && 'cursor-not-allowed text-ink-faint opacity-60 hover:text-ink-faint',
              )}
            >
              {item.label}
            </button>
          )
        })}
      </div>
      {active && (
        <div
          role="tabpanel"
          id={`${baseId}-panel-${active.id}`}
          aria-labelledby={`${baseId}-tab-${active.id}`}
          tabIndex={0}
          className="min-h-0 flex-1 pt-4"
        >
          {active.content}
        </div>
      )}
    </div>
  )
}
