/** Images de l'assemblage (P10G) : vol mesuré vers la place exacte de chaque image dans le BlueprintPhone. */
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { AssemblyImage } from './assembly'

/** Vol d'une image (P10G). Modifiable par les tests. */
export const IMAGE_FLIGHT = {
  ms: 600,
  /** Attente maximale de l'accueil du BlueprintPhone (rendu sous l'écran assemblé) avant de décider sans lui. */
  waitPhoneMs: 2000,
}

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

/** Ce que devient une image de l'assemblage. */
export type ImageFate =
  /** vole de sa vignette (`from`, fenêtre) vers sa place (`to`, fenêtre) */
  | { kind: 'flying'; from: Box; to: Box; place: Box; radius: string }
  /** posée dans l'écran assemblé, exactement là où le BlueprintPhone l'affiche (`place` : relatif à l'écran) */
  | { kind: 'placed'; place: Box; radius: string }
  /** pas d'emplacement visible et mesurable dans le BlueprintPhone : apparaît en fondu au relais, sans vol */
  | { kind: 'skipped' }

const toBox = (rect: DOMRect | Box): Box => ({ left: rect.left, top: rect.top, width: rect.width, height: rect.height })

/**
 * Place d'une image dans l'écran assemblé, relative à l'écran (en pixels CSS de l'écran, avant mise à l'échelle) ;
 * null si l'image n'est pas mesurable (taille nulle) ou entièrement hors de l'écran visible.
 * Une image en partie visible est gardée : l'écran la coupe une fois posée, comme le BlueprintPhone.
 */
export function placeInScreen(target: Box, screen: Box, scale = 1): Box | null {
  if (target.width <= 0 || target.height <= 0 || screen.width <= 0 || screen.height <= 0) return null
  const visible = target.top < screen.top + screen.height && target.top + target.height > screen.top && target.left < screen.left + screen.width && target.left + target.width > screen.left
  if (!visible) return null
  const s = scale > 0 && Number.isFinite(scale) ? scale : 1
  return { left: (target.left - screen.left) / s, top: (target.top - screen.top) / s, width: target.width / s, height: target.height / s }
}

interface Measured {
  target: HTMLElement
  screen: HTMLElement
}

/** L'image du BlueprintPhone (chargé, invisible, sous l'écran assemblé) qui montre cet asset, et l'écran assemblé. */
function find(root: HTMLElement | null, image: AssemblyImage): Measured | null {
  const screen = root?.querySelector<HTMLElement>('[data-testid="assembly-screen"]')
  const target = root?.querySelector<HTMLElement>(`[data-testid="real-phone"] img[data-asset="${CSS.escape(image.assetId)}"]`)
  return screen && target ? { target, screen } : null
}

function measure(found: Measured): { place: Box; target: Box; radius: string } | null {
  const screenRect = found.screen.getBoundingClientRect()
  const targetRect = found.target.getBoundingClientRect()
  const scale = found.screen.offsetWidth ? screenRect.width / found.screen.offsetWidth : 1
  const place = placeInScreen(toBox(targetRect), toBox(screenRect), scale)
  if (!place) return null
  return { place, target: toBox(targetRect), radius: getComputedStyle(found.target).borderRadius || '0px' }
}

/**
 * Sort de chaque image (état tenu par l'appelant, qui en déduit les images arrivées pour l'assemblage), décidé quand elle est « posée » par l'assemblage (`placedCount` augmente) :
 * vol mesuré de la vignette vers la position exacte de la même image dans le BlueprintPhone, puis posée ;
 * mouvement réduit : posée directement (fondu) ; pas de position exacte : pas d'animation (fondu au relais).
 */
export function useImageFates(
  rootRef: React.RefObject<HTMLElement | null>,
  images: AssemblyImage[],
  placedCount: number,
  reduce: boolean,
  [fates, setFates]: [Record<string, ImageFate>, Dispatch<SetStateAction<Record<string, ImageFate>>>],
) {
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  // l'accueil du BlueprintPhone peut finir son rendu juste après : on le réessaie quelques instants
  const [retry, setRetry] = useState(0)
  const waitingSince = useRef<number | null>(null)

  useEffect(() => {
    const pending = images.slice(0, placedCount).filter((image) => !fates[image.key])
    if (pending.length === 0) return
    const home = rootRef.current?.querySelector('[data-testid="real-phone"] [data-screen="home"]')
    if (!home) {
      waitingSince.current ??= Date.now()
      if (Date.now() - waitingSince.current < IMAGE_FLIGHT.waitPhoneMs) {
        const timer = setTimeout(() => {
          timers.current.delete(timer)
          setRetry((count) => count + 1)
        }, 50)
        timers.current.add(timer)
        return
      }
    }
    const next: Record<string, ImageFate> = {}
    for (const image of pending) {
      const found = find(rootRef.current, image)
      const measured = found ? measure(found) : null
      if (!found || !measured) {
        next[image.key] = { kind: 'skipped' }
        continue
      }
      const thumb = rootRef.current?.querySelector<HTMLElement>(`[data-image-thumb="${CSS.escape(image.key)}"]`)
      const from = thumb ? toBox(thumb.getBoundingClientRect()) : null
      if (reduce || !from || from.width <= 0) {
        next[image.key] = { kind: 'placed', place: measured.place, radius: measured.radius }
        continue
      }
      next[image.key] = { kind: 'flying', from, to: measured.target, place: measured.place, radius: measured.radius }
      // posée à l'arrivée, à la position remesurée (la page a pu bouger pendant le vol)
      const timer = setTimeout(() => {
        timers.current.delete(timer)
        const again = measure(found)
        setFates((current) => ({ ...current, [image.key]: { kind: 'placed', place: again?.place ?? measured.place, radius: again?.radius ?? measured.radius } }))
      }, IMAGE_FLIGHT.ms)
      timers.current.add(timer)
    }
    setFates((current) => ({ ...current, ...next }))
  }, [images, placedCount, fates, setFates, reduce, rootRef, retry])

  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach(clearTimeout)
  }, [])

}
