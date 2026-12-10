import type { ReactNode } from 'react'
import type { ResolvedApp } from '../../../features/blueprint/resolve'

/** Barre du haut : action à gauche (retour, menu), nom de l'app (blueprint). */
export function TopBar({ app, leading }: { app: ResolvedApp; leading?: ReactNode }) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-current/10 bg-(--bp-navbar-bg) px-3 text-(--bp-navbar-text)">
      {leading}
      <p className="min-w-0 flex-1 truncate font-(family-name:--bp-font-heading) text-base font-semibold">{app.identity.name}</p>
    </header>
  )
}
