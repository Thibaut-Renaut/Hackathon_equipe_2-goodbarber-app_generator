/** Fond aurore de /generate : palettes, intensité et détection de l'effet cannelé (voir components/create/AuroraBackground.tsx). */

export type AuroraTone = 'cool' | 'warm' | 'hot'

/** Couleurs des trois ambiances (aussi utilisées par le test de contraste). */
export const AURORA_PALETTES: Record<AuroraTone, readonly string[]> = {
  cool: ['#bfd0d7', '#fff2e3', '#d9e3e8', '#f5c389'],
  warm: ['#fff2e3', '#f5c389', '#fe6c75', '#ffd9b0'],
  hot: ['#fe6c75', '#f5c389', '#fff2e3', '#ff9aa0'],
}

/** Opacité maximale d'une ambiance (avant voile blanc) : borne utilisée par le test de contraste. P10F : 0,42 → 0,34 ; P10G : 0,34 → 0,46 (+35 %, fond plus présent). */
export const AURORA_MAX_STRENGTH = 0.46

export const FLUTED_FILTER_ID = 'gb-aurora-fluted'

/**
 * Vrai si le navigateur applique un filtre SVG en `backdrop-filter` (Chromium seulement : Safari et Firefox
 * acceptent la syntaxe sans rendre l'effet, d'où la vérification du moteur en plus de `CSS.supports`).
 */
export function supportsFlutedBackdrop(): boolean {
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function' || typeof navigator === 'undefined') return false
  const syntax = CSS.supports('backdrop-filter', `url(#${FLUTED_FILTER_ID})`) || CSS.supports('-webkit-backdrop-filter', `url(#${FLUTED_FILTER_ID})`)
  if (!syntax) return false
  const brands = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }).userAgentData?.brands
  if (brands) return brands.some((item) => /Chromium/i.test(item.brand))
  return /\bChrome\/\d+/.test(navigator.userAgent) && !/Firefox|FxiOS|CriOS|EdgiOS/.test(navigator.userAgent)
}
