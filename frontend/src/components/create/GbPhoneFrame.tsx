import type { ReactNode } from 'react'

/**
 * Cadre de téléphone de /generate, au style de l'aperçu « Mon app » du back office GoodBarber : bordure épaisse
 * bleu nuit presque noir (#0F1A2E, ≈ 8 px), grands coins arrondis, écran clair, sans encoche, barre d'état ni ombre
 * marquée (generate.css, section « Téléphone »). La page / garde son propre cadre (.gb-phone).
 */
export function GbPhoneFrame({ children }: { children?: ReactNode }) {
  return (
    <div className="gb-device" data-testid="gb-phone-frame">
      <div className="gb-device-screen">{children}</div>
    </div>
  )
}
