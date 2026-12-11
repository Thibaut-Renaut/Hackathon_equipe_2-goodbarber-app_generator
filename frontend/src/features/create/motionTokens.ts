/**
 * Mouvement de /generate (P10J) : trois durées et une seule courbe, partout (motion et CSS).
 * Mêmes valeurs dans generate.css (`--gen-d-fast`, `--gen-d-base`, `--gen-d-slow`, `--gen-ease`), vérifiées par test.
 * - fast : retours d'interaction (survol, appui, effacement d'une réponse) ;
 * - base : changements de texte (phrases, logs, titres, apparition d'un bloc) ;
 * - slow : la scène et le téléphone (entrée de la scène, déplacements de mise en page, relais).
 * Mouvement réduit : simples fondus (MotionConfig reducedMotion="user" retire déjà les transformations).
 */
import type { Transition } from 'motion/react'

export const DURATION_MS = { fast: 150, base: 300, slow: 600 } as const
export type DurationName = keyof typeof DURATION_MS

/** Courbe unique (décélération douce). */
export const EASE = [0.22, 1, 0.36, 1] as const

/** Transition motion d'une durée des tokens ; en mouvement réduit, un fondu court. */
export function tween(name: DurationName, reduce = false, delayMs = 0): Transition {
  if (reduce) return { duration: DURATION_MS.fast / 1000 }
  return { duration: DURATION_MS[name] / 1000, ease: EASE, delay: delayMs / 1000 }
}
