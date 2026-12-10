import type { CSSProperties, ReactNode } from 'react'
import { themeCssVars, type LoadedFonts, type ResolvedTheme } from '../../features/blueprint/theme'

/**
 * Applique le thème du blueprint au cadre du téléphone UNIQUEMENT : variables CSS `--bp-*` posées en style
 * sur cet élément, héritées par ses seuls descendants. Rien n'est écrit sur :root ni dans une feuille globale.
 */
export function PhoneThemeScope({ theme, loadedFonts, children }: { theme: ResolvedTheme; loadedFonts?: LoadedFonts; children: ReactNode }) {
  const style = themeCssVars(theme, loadedFonts) as CSSProperties
  return (
    <div
      data-testid="phone-theme-scope"
      style={style}
      className="flex h-full min-h-0 flex-col bg-(--bp-background) font-(family-name:--bp-font-body) text-(--bp-text)"
    >
      {children}
    </div>
  )
}
