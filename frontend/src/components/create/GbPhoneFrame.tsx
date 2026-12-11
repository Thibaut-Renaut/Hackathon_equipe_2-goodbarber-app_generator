import type { ReactNode } from 'react'

/**
 * Cadre de téléphone de /generate, au style de la page Create de GoodBarber (déjà reproduit sur / : `.gb-phone`
 * de gb-create.css, 331 × 672, coins de 26 px, fond blanc, ombre douce), sans encoche ni barre d'état.
 * Classes propres (`gb-device`) : les règles de `.gb-phone` (position collante, réduction selon la hauteur)
 * restent celles de la page / et ne s'appliquent pas ici.
 */
export function GbPhoneFrame({ children }: { children?: ReactNode }) {
  return (
    <div className="gb-device" data-testid="gb-phone-frame">
      <div className="gb-device-screen">{children}</div>
    </div>
  )
}
