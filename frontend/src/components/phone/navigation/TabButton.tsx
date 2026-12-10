import type { Icon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { cn } from '../../ui/cn'

/** Onglet de la barre du bas : icône + libellé, état actif porté par aria-current (et pas seulement la couleur). */
export function TabButton({ icon: IconComponent, label, active, disabled, onClick }: { icon: Icon; label: string; active: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 pt-1.5 pb-2 text-[10px] leading-tight disabled:opacity-40',
        active ? 'font-semibold text-(--bp-primary)' : 'opacity-75',
      )}
    >
      <IconComponent aria-hidden="true" size={22} weight={active ? 'fill' : 'regular'} />
      <span className="w-full truncate">{label}</span>
      <span aria-hidden="true" className={cn('h-0.5 w-5 rounded-full', active ? 'bg-(--bp-primary)' : 'bg-transparent')} />
    </button>
  )
}

export function BottomBar({ children }: { children: ReactNode }) {
  return (
    <nav aria-label="Navigation de l’app" className="flex shrink-0 border-t border-current/10 bg-(--bp-navbar-bg) text-(--bp-navbar-text)">
      {children}
    </nav>
  )
}
