/** Contrastes WCAG 2.x (fonctions pures). */

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i

/** Même motif que `HexColor` (common.schema.json), en 3 ou 6 chiffres. */
export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value)
}

function channels(hex: string): [number, number, number] {
  let digits = hex.slice(1)
  if (digits.length === 3) digits = [...digits].map((d) => d + d).join('')
  return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16) / 255) as [number, number, number]
}

/** Luminance relative (WCAG). */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Ratio de contraste entre deux couleurs (1 à 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** Seuil AA pour du texte courant. */
export const WCAG_AA = 4.5

export interface ContrastCheck {
  /** Libellé lisible de la paire, ex. « texte / fond ». */
  label: string
  foregroundRole: string
  backgroundRole: string
  foreground: string
  background: string
  ratio: number
  passesAA: boolean
}

export function checkContrast(label: string, fg: [string, string], bg: [string, string]): ContrastCheck {
  const ratio = contrastRatio(fg[1], bg[1])
  return {
    label,
    foregroundRole: fg[0],
    backgroundRole: bg[0],
    foreground: fg[1],
    background: bg[1],
    ratio: Math.round(ratio * 100) / 100,
    passesAA: ratio >= WCAG_AA,
  }
}
