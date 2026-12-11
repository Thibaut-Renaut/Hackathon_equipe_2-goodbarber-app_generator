import { DEMO_MODE } from '../data/demoMode'
import { EXAMPLE_SCENARIO } from '../data/exampleScenario'
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { MotionGlobalConfig } from 'motion/react'
import { afterEach, beforeEach, vi } from 'vitest'

// motion (scène de /generate) : animations terminées immédiatement en test (sorties comprises).
MotionGlobalConfig.skipAnimations = true

/** Largeur d'écran simulée pour les media queries (jsdom n'implémente pas matchMedia). */
let viewportWidth = 1920

export function setViewportWidth(width: number) {
  viewportWidth = width
}

function matches(query: string): boolean {
  const min = /min-width:\s*(\d+)px/.exec(query)
  const max = /max-width:\s*(\d+)px/.exec(query)
  return (!min || viewportWidth >= Number(min[1])) && (!max || viewportWidth <= Number(max[1]))
}

/** Globales de test (matchMedia, Image, fetch, stockage, scénario d'exemples) : avant chaque test, et pour un rendu de chauffe (render.tsx). */
export function installTestGlobals() {
  viewportWidth = 1920
  // indépendant du frontend/.env local (VITE_DEMO) : les tests qui en ont besoin l'activent eux-mêmes
  DEMO_MODE.enabled = false
  window.localStorage.clear()
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return matches(query)
    },
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }))
  // mode Exemples : les tests existants portent sur les exemples d'origine (le scénario « photos » a ses propres tests)
  EXAMPLE_SCENARIO.current = 'original'
  // jsdom ne charge pas les images : un préchargement (new Image) réussit au tour suivant, sauf adresse contenant « broken »
  vi.stubGlobal('Image', TestImage)
  // Le backend n'est pas lancé pendant les tests : /api/health répond « injoignable ».
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('fetch indisponible en test'))))
}

beforeEach(installTestGlobals)

/** Image de préchargement pour jsdom (voir useImageLoads). */
class TestImage {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  set src(value: string) {
    queueMicrotask(() => (value.includes('broken') ? this.onerror?.() : this.onload?.()))
  }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
