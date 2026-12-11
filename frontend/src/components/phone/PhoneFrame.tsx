import type { ReactNode } from 'react'

/**
 * Cadre de téléphone sobre (proportions 390 × 844), sans imitation d'une marque : un bord sombre arrondi
 * et l'écran. La largeur suit la colonne, bornée pour rester lisible en 1920 × 1080.
 */
export function PhoneFrame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="region" aria-label={label} className="mx-auto w-full max-w-[340px] projector:max-w-[380px]">
      <div className="aspect-[390/844] w-full rounded-[2.4rem] border-[9px] border-ink bg-ink shadow-pop">
        <div className="flex h-full w-full flex-col overflow-hidden rounded-[1.8rem]">{children}</div>
      </div>
    </div>
  )
}
