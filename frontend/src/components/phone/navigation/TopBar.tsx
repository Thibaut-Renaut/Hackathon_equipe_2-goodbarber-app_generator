import { useState, type ReactNode } from 'react'
import type { ResolvedApp } from '../../../features/blueprint/resolve'
import { usePhoneDisplay } from '../phoneContext'

/**
 * Barre du haut : action à gauche (retour, menu), nom de l'app (blueprint).
 * Parcours client (P10F) : le logo de l'app (`app_identity.logo_asset_ref`) est posé avant le nom s'il peut être
 * affiché (servi par le backend) ; sinon rien, le nom reste seul. Le Studio n'est pas concerné.
 */
export function TopBar({ app, leading }: { app: ResolvedApp; leading?: ReactNode }) {
  const { audience, imageSrc } = usePhoneDisplay()
  const [logoFailed, setLogoFailed] = useState(false)
  const logo = app.identity.logo
  const logoSrc = audience === 'client' && logo?.status === 'available' && !logoFailed ? imageSrc(logo.asset) : null
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-current/10 bg-(--bp-navbar-bg) px-3 text-(--bp-navbar-text)">
      {leading}
      {logoSrc && logo?.status === 'available' && (
        <img src={logoSrc} alt={logo.alt ?? ''} onError={() => setLogoFailed(true)} className="h-7 w-auto max-w-16 shrink-0 object-contain" data-testid="app-logo" />
      )}
      <p className="min-w-0 flex-1 truncate font-(family-name:--bp-font-heading) text-base font-semibold">{app.identity.name}</p>
    </header>
  )
}
