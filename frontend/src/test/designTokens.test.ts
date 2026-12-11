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

function token(name: string): string {
  const match = css.match(new RegExp(`--${name}:\\s*([^;]+);`))
  if (!match) throw new Error(`token --${name} absent`)
  return match[1].trim()
}

describe('tokens de /generate', () => {
  it('contraste AA de chaque couleur de texte sur chaque fond où elle apparaît', () => {
    const backgrounds = ['gen-bg', 'gen-bg-soft']
    for (const text of ['gen-text', 'gen-text-2', 'gen-text-3', 'gen-error']) {
      for (const background of backgrounds) {
        expect(contrastRatio(token(text), token(background)), `${text} sur ${background}`).toBeGreaterThanOrEqual(WCAG_AA)
      }
    }
    // bouton principal, bouton désactivé, texte d'exemple du champ
    expect(contrastRatio(token('gen-on-accent'), token('gen-accent')), 'texte du bouton principal').toBeGreaterThanOrEqual(WCAG_AA)
    expect(contrastRatio(token('gen-on-accent'), token('gen-accent-hover')), 'bouton principal survolé').toBeGreaterThanOrEqual(WCAG_AA)
    expect(contrastRatio(token('gen-disabled-text'), token('gen-disabled-bg')), 'bouton désactivé').toBeGreaterThanOrEqual(WCAG_AA)
    // anneau de focus : contraste non textuel ≥ 3:1 sur les fonds
    for (const background of backgrounds) expect(contrastRatio(token('gen-focus'), token(background))).toBeGreaterThanOrEqual(3)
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
