/**
 * Système de design de /generate (P10J) : les tokens de generate.css respectent les règles de la mission
 * (contraste AA de tous les textes, tailles minimales, échelle d'espacement, une courbe, trois durées alignées sur motionTokens.ts).
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { contrastRatio, WCAG_AA } from '../features/blueprint/contrast'
import { DURATION_MS, EASE } from '../features/create/motionTokens'

const css = readFileSync(path.resolve(process.cwd(), 'src/components/create/generate.css'), 'utf8')
const goodbarberCss = readFileSync(path.resolve(process.cwd(), 'src/components/create/gb-create.css'), 'utf8')

function token(name: string): string {
  const match = css.match(new RegExp(`--${name}:\\s*([^;]+);`))
  if (!match) throw new Error(`token --${name} absent`)
  return match[1].trim()
}

describe('tokens de /generate', () => {
  it('charte GoodBarber : chaque couleur des tokens vient de la page / (gb-create.css), aucune n\'est inventée', () => {
    const block = css.slice(css.indexOf('--gen-text:'), css.indexOf('--gen-r-sm:'))
    const colors = [...block.matchAll(/--gen-[\w-]+:\s*(#[0-9a-f]{6}|rgba\([^)]+\))/gi)].map((match) => match[1].toLowerCase())
    expect(colors.length).toBeGreaterThan(10)
    for (const color of colors) {
      if (color === '#ffffff') continue // blanc (#fff dans gb-create.css)
      expect(goodbarberCss.toLowerCase(), color).toContain(color)
    }
    expect(token('gen-accent')).toBe('#fe6c75')
    expect(token('gen-text')).toBe('#1c2a39')
  })

  it('contraste AA de chaque couleur de texte sur chaque fond où elle apparaît', () => {
    // blanc : tous les textes ; crème (cartes, pastilles, carrés) : texte encre et erreur seulement,
    // le gris GoodBarber #6a707f n'y fait que 4,499:1 et n'y est jamais posé
    for (const text of ['gen-text', 'gen-text-2', 'gen-text-3', 'gen-error']) {
      expect(contrastRatio(token(text), token('gen-bg')), `${text} sur blanc`).toBeGreaterThanOrEqual(WCAG_AA)
    }
    for (const text of ['gen-text', 'gen-error']) {
      expect(contrastRatio(token(text), token('gen-bg-soft')), `${text} sur crème`).toBeGreaterThanOrEqual(WCAG_AA)
    }
    // bouton principal : texte encre sur le saumon (comme GoodBarber), y compris survolé (voile blanc à 30 %)
    expect(contrastRatio(token('gen-on-accent'), token('gen-accent')), 'texte du bouton principal').toBeGreaterThanOrEqual(WCAG_AA)
    expect(contrastRatio(token('gen-on-accent'), '#fe989e'), 'bouton principal survolé (#fe6c75 sous 30 % de blanc)').toBeGreaterThanOrEqual(WCAG_AA)
    expect(token('gen-accent-veil')).toBe('rgba(255, 255, 255, 0.3)')
    // bouton principal désactivé : même saumon et même texte encre (couvert ci-dessus) ; bouton secondaire désactivé : gris sur blanc
    expect(contrastRatio(token('gen-disabled-text'), token('gen-bg')), 'bouton secondaire désactivé').toBeGreaterThanOrEqual(WCAG_AA)
    expect(css).toMatch(/\.gb-next:disabled,[^{]*\{[^}]*background: var\(--gen-accent\);[^}]*color: var\(--gen-on-accent\);/)
    // anneau de focus : encre, contraste non textuel ≥ 3:1 sur les fonds (le saumon seul ne fait que 2,76:1)
    for (const background of ['gen-bg', 'gen-bg-soft']) expect(contrastRatio(token('gen-focus'), token(background))).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(token('gen-accent'), token('gen-bg'))).toBeLessThan(3)
  })

  it('aucun texte sous 12 px, une échelle de tailles limitée', () => {
    const sizes = [...css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map((match) => Number(match[1]))
    // seules exceptions : l'écran assemblé reproduit le BlueprintPhone (onglets de 10 px, comme l'app)
    const outsidePhone = css.split('/* ——— Écran assemblé')[0] + css.split('/* ——— Carte de validation')[1]
    for (const size of [...outsidePhone.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map((match) => Number(match[1]))) {
      expect(size).toBeGreaterThanOrEqual(12)
    }
    expect(sizes.length).toBeGreaterThan(0)
    expect(token('gen-fs-xs')).toBe('12px')
    expect(token('gen-fs-sm')).toBe('14px')
  })

  it('espacements sur une échelle de 4 px', () => {
    for (const step of [1, 2, 3, 4, 5, 6, 7, 8]) expect(parseInt(token(`gen-sp-${step}`), 10) % 4).toBe(0)
  })

  it('mouvement : trois durées et une courbe, identiques en CSS et dans motion', () => {
    expect(token('gen-d-fast')).toBe(`${DURATION_MS.fast}ms`)
    expect(token('gen-d-base')).toBe(`${DURATION_MS.base}ms`)
    expect(token('gen-d-slow')).toBe(`${DURATION_MS.slow}ms`)
    expect(token('gen-ease')).toBe(`cubic-bezier(${EASE.join(', ')})`)
    // plus de fond aurore ni de lueur colorée
    expect(css).not.toMatch(/gb-aurora/)
  })
})
