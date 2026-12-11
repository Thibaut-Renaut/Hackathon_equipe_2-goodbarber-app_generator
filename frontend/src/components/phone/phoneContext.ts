import { createContext, use } from 'react'
import type { InventoryAsset } from '../../features/blueprint/resolve'

/** Écran affiché dans le téléphone. */
export type PhoneScreen = { kind: 'home' } | { kind: 'section'; sectionId: string } | { kind: 'more' }

export interface PhoneDisplay {
  /** Interrupteur « Afficher les origines ». */
  showOrigins: boolean
  /**
   * URL d'une image servie par le backend (choix B1), ou null : mode Exemples, pas de projet, etc.
   * Jamais l'URL d'origine de l'asset (`source_url`).
   */
  imageSrc: (asset: InventoryAsset) => string | null
  navigate: (screen: PhoneScreen) => void
  /** Langue de l'app (`app_identity.language`) pour les dates et les prix. */
  locale: string
  /**
   * studio : annotations de contrôle (raisons des emplacements vides, identifiants, URL, contenu généré).
   * client (parcours /generate, P10D) : l'app seule, sans annotation technique ni marque d'origine.
   */
  audience: 'studio' | 'client'
}

export const PhoneDisplayContext = createContext<PhoneDisplay | null>(null)

/** Préférences d'affichage de l'aperçu (état local du BlueprintPhone, pas un store global). */
export function usePhoneDisplay(): PhoneDisplay {
  const value = use(PhoneDisplayContext)
  if (!value) throw new Error('usePhoneDisplay doit être utilisé dans <BlueprintPhone>')
  return value
}
