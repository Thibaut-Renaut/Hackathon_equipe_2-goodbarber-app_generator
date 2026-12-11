import type { ReactNode } from 'react'
import { cn } from '../ui/cn'
import { useGbRootClass } from './useGbRootClass'
import './gb-create.css'

/** État d'une étape de la barre (styles de la référence : active = contour corail, done = pastille corail cochée). */
export type GbStepState = 'pending' | 'active' | 'done'

export interface GbStep {
  label: string
  state: GbStepState
}

/**
 * Cadre commun des pages client (/ et /generate) : classe racine .gb-create (styles isolés du Studio), en-tête fixe
 * avec logo et barre d'étapes, contenu sur deux colonnes (gauche : `children`, droite : `phone`), pied de page fixe.
 * Pas de navigation du Studio.
 */
export function GbPage({ steps, phone, footer, children }: { steps: GbStep[]; phone: ReactNode; footer?: ReactNode; children: ReactNode }) {
  useGbRootClass()
  return (
    <div className="gb-create">
      <GbHeader steps={steps} />
      <main className="gb-main">
        <div className="gb-columns">
          <div className="gb-left">{children}</div>
          <aside className="gb-preview" aria-label="Aperçu de l’app">
            {phone}
          </aside>
        </div>
      </main>
      {footer}
    </div>
  )
}

/**
 * En-tête fixe : logo, barre d'étapes (page /) et zone de droite libre.
 * Sans `steps` (page /generate, P10E) : pas de barre d'étapes, la scène porte son propre indicateur.
 */
export function GbHeader({ steps, right }: { steps?: GbStep[]; right?: ReactNode }) {
  const currentIndex = steps ? Math.max(0, steps.findIndex((step) => step.state === 'active')) : 0
  return (
    <header className="gb-header">
      <div className="gb-header-inner">
        <div className="gb-header-left">
          <a className="gb-logo" href="/">
            <img src="/gb-create/logo-goodbarber.svg" alt="GoodBarber" width={177} height={38} />
          </a>
        </div>
        {steps && (
          <div className="gb-steps-wrapper">
            <ol className="gb-steps" aria-label="Étapes">
              {steps.map((step, index) => (
                <li
                  key={step.label}
                  className={cn('gb-step', step.state === 'active' && 'is-active', step.state === 'done' && 'is-done')}
                  aria-current={step.state === 'active' ? 'step' : undefined}
                >
                  <StepNumber number={index + 1} />
                  <span className="gb-step-label">
                    {step.label}
                    {step.state === 'done' && <span className="sr-only"> (terminée)</span>}
                  </span>
                </li>
              ))}
            </ol>
            <div className="gb-steps-legend" aria-hidden="true">
              <span className="gb-steps-legend-count">
                Étape {currentIndex + 1} sur {steps.length}
              </span>
              <span>·</span>
              <span className="gb-steps-legend-name">{steps[currentIndex]?.label}</span>
            </div>
          </div>
        )}
        <div className="gb-header-right">{right}</div>
      </div>
    </header>
  )
}

/** Pastille numérotée (le chiffre est remplacé par une coche quand l'étape est faite, en CSS). */
export function StepNumber({ number }: { number: number }) {
  return (
    <span className="gb-step-num" aria-hidden="true">
      <span>{number}</span>
      <svg viewBox="0 0 16 16" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 8.5l3.2 3.2L13 4.8" />
      </svg>
    </span>
  )
}

/** Maquette de téléphone de la référence (331 × 672, collante). */
export function GbPhone({ children }: { children: ReactNode }) {
  return (
    <div className="gb-phone">
      <div className="gb-phone-screen">{children}</div>
    </div>
  )
}

/** Écran d'attente du téléphone (squelette, voile, icône, texte). */
export function GbPhonePlaceholder({ label }: { label: string }) {
  return (
    <div className="gb-placeholder">
      <div className="gb-placeholder-layer">
        <img src="/gb-create/mobile.svg" alt="" width={29} height={39} />
        <span className="gb-placeholder-label" data-testid="phone-placeholder">
          {label}
        </span>
      </div>
    </div>
  )
}

/** Pied de page fixe avec dégradé blanc, qui porte le bouton principal. */
export function GbFooter({ children }: { children: ReactNode }) {
  return <footer className="gb-footer">{children}</footer>
}
