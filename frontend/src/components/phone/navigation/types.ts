import type { ReactNode } from 'react'
import type { ResolvedApp, ResolvedNavItem } from '../../../features/blueprint/resolve'
import type { PhoneScreen } from '../phoneContext'

export interface NavigationProps {
  app: ResolvedApp
  screen: PhoneScreen
  /** Entrées triées par `order`. */
  items: ResolvedNavItem[]
  onSelect: (item: ResolvedNavItem) => void
  onHome: () => void
  /** Contenu de l'écran courant (accueil ou rubrique). */
  children: ReactNode
}

/** Une entrée de navigation est active si elle vise l'écran affiché (l'accueil pour la rubrique `home`). */
export function isItemActive(item: ResolvedNavItem, screen: PhoneScreen, homeSectionId: string | null): boolean {
  if (screen.kind === 'home') return item.sectionId === homeSectionId
  if (screen.kind === 'section') return item.sectionId === screen.sectionId
  return false
}

/** Au-delà de ce nombre d'entrées, `tab_bar_with_more` regroupe la suite sous « Plus ». */
export const TAB_BAR_MAX_ITEMS = 5
/** Onglets visibles avant « Plus » quand le seuil est dépassé. */
export const TAB_BAR_VISIBLE_WITH_MORE = 4
