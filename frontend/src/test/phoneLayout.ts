import { vi } from 'vitest'

/** Positions du BlueprintPhone de démonstration (jsdom ne calcule pas la mise en page). */
export const PHONE_LAYOUT = {
  /** écran assemblé : 300 × 600, en (500, 100) */
  screen: { left: 500, top: 100, width: 300, height: 600 },
  /** emplacements des images dans le BlueprintPhone ; absent : image hors écran */
  targets: {
    asset_hero: { left: 500, top: 148, width: 300, height: 225 },
    // première image de contenu : en partie visible (bas de l'écran à 700)
    asset_beach: { left: 516, top: 620, width: 268, height: 151 },
  } as Record<string, { left: number; top: number; width: number; height: number }>,
  thumb: { left: 900, top: 300, width: 84, height: 84 },
}

const rect = ({ left, top, width, height }: { left: number; top: number; width: number; height: number }) =>
  ({ left, top, width, height, x: left, y: top, right: left + width, bottom: top + height, toJSON: () => ({}) }) as DOMRect

/** getBoundingClientRect de l'écran assemblé, des images du BlueprintPhone et des vignettes. */
export function stubPhoneLayout() {
  const spy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.matches('[data-testid="assembly-screen"]')) return rect(PHONE_LAYOUT.screen)
    if (this.matches('[data-image-thumb]')) return rect(PHONE_LAYOUT.thumb)
    if (this.matches('[data-testid="real-phone"] img[data-asset]')) {
      const target = PHONE_LAYOUT.targets[this.getAttribute('data-asset') ?? '']
      return rect(target ?? { left: 516, top: 1200, width: 268, height: 151 })
    }
    return rect({ left: 0, top: 0, width: 0, height: 0 })
  })
  return () => spy.mockRestore()
}
