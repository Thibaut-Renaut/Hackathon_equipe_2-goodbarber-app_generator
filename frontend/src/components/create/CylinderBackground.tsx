/**
 * Fond du formulaire de /generate (P10G) : cylindre d'apps GoodBarber qui tourne lentement, en CSS 3D.
 *
 * Adapté de « Cylinder Carousel » de Vengeance UI :
 *   https://www.vengenceui.com/components/cylinder-carousel
 *   source : https://github.com/Ashutoshx7/VengeanceUI/blob/main/src/components/ui/cylinder-carousel.tsx
 * Changements : pas de `cn` ni de Tailwind (styles dans generate.css), keyframes dans la feuille de style,
 * `tan()` calculé en JS (variable `--tan`), pause quand l'onglet est caché, immobile avec prefers-reduced-motion,
 * captures locales des 19 aperçus GoodBarber, décoratif (aria-hidden).
 *
 * Licence d'origine (MIT) :
 *   Copyright (c) 2025-2026 Ashutoshx7
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 *   documentation files (the "Software"), to deal in the Software without restriction, including without limitation
 *   the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
 *   permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 *   The above copyright notice and this permission notice shall be included in all copies or substantial portions of
 *   the Software.
 *
 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
 *   THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 *   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
 *   TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 *   SOFTWARE.
 */
import { useReducedMotion } from 'motion/react'
import type { CSSProperties } from 'react'
import { SHOWCASE_IDS, showcaseShot } from '../../features/create/showcase'
import { ONE_STEP } from '../../features/create/stage'
import { useDocumentVisible } from './useDocumentVisible'

/** Captures des aperçus GoodBarber (public/gb-create/previews, ordre fixe de templates.ts). */
const SHOTS = SHOWCASE_IDS.map(showcaseShot)
/** tan(demi-angle entre deux cartes) : rayon du cylindre = (demi-largeur + espace) / tan. */
const TAN = Math.tan(Math.PI / SHOTS.length)

export function CylinderBackground() {
  const visible = useDocumentVisible()
  const still = Boolean(useReducedMotion())
  const state = still ? 'still' : visible ? 'running' : 'paused'
  const style = { '--n': SHOTS.length, '--tan': TAN, '--turn': `${ONE_STEP.cylinderTurnS}s` } as CSSProperties
  return (
    <div className="gb-cyl" aria-hidden="true" data-testid="cylinder" data-state={state} style={style}>
      <div className={`gb-cyl-ring is-${state}`}>
        {SHOTS.map((src, index) => (
          <img key={src} className="gb-cyl-card" src={src} alt="" decoding="async" draggable={false} style={{ '--i': index } as CSSProperties} />
        ))}
      </div>
    </div>
  )
}
