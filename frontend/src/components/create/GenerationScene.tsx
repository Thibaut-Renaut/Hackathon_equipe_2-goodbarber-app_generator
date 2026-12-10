import { AnimatePresence, m, useReducedMotion, type Transition } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { approveReview } from '../../api/runs'
import { CLIENT_STEPS, type ClientProgress } from '../../features/create/clientSteps'
import { beatStepIndex, sceneCopy, sourceChips, targetBeat } from '../../features/create/scene'
import { usePacedBeats } from '../../features/create/usePacedBeats'
import type { LiveSource } from '../../features/run/derive'
import type { AppBlueprint } from '../../types/generated'
import { DesignedPreview } from '../phone/DesignedPreview'
import { AuroraBackground, type AuroraTone } from './AuroraBackground'
import { GbPhonePlaceholder } from './GbLayout'

export interface GenerationSceneProps {
  progress: ClientProgress
  sources: readonly LiveSource[]
  blueprint: AppBlueprint | null
  blueprintRef: string | null
  latestArtifacts: Record<string, string>
  /** Nom saisi (ou domaine du site), montré en grand à l'étape « Your info ». */
  introName: string | null
  demo: boolean
  runId: string | null
  onRelease: () => void
  previewUrl: string | null
  studioLink: string
  onTryAgain: () => void
  /** Force l'effet cannelé du fond (true) ou son repli (false) ; par défaut : détection. */
  fluted?: boolean
}

const EASE_OUT: Transition['ease'] = [0.22, 1, 0.36, 1]

function toneOf(stepIndex: number): AuroraTone {
  if (stepIndex <= 1) return 'cool'
  if (stepIndex === 2) return 'warm'
  return 'hot'
}

/** Positions des pastilles de sources autour du centre de la zone visuelle (ellipse, ordre fixe). */
function chipOffset(index: number): { x: number; y: number } {
  const angle = -Math.PI / 2 + index * ((2 * Math.PI) / 6) + (index % 2 ? 0.25 : 0)
  return { x: Math.round(Math.cos(angle) * 170), y: Math.round(Math.sin(angle) * 130) }
}

/**
 * Scène de génération (P10E) : une phrase, une ligne secondaire, 5 points d'avancement ; le fond aurore et
 * une chorégraphie par étape (nom, sources, téléphone, rubriques, app prête). Le beat montré suit l'avancement
 * réel du run, au rythme de usePacedBeats (jamais plus d'un changement de phrase toutes les 1,5 s).
 */
export function GenerationScene(props: GenerationSceneProps) {
  const { progress, sources, blueprint, blueprintRef, latestArtifacts, introName, demo, runId, onRelease, previewUrl, studioLink, onTryAgain, fluted } = props
  const beat = usePacedBeats(targetBeat(progress))
  const reduce = useReducedMotion() ?? false

  const failed = beat === 'failed'
  const ready = beat === 'ready'
  const stepIndex = failed ? progress.currentIndex : beatStepIndex(beat)
  const link = demo ? null : previewUrl
  const copy = sceneCopy(beat, progress, { demo, previewAvailable: Boolean(link) })
  const chips = useMemo(() => sourceChips(sources), [sources])
  const sections = useMemo(() => sectionLabels(blueprint), [blueprint])
  const showPhone = !failed && stepIndex >= 2

  // reduced motion : de simples fondus courts (MotionConfig neutralise déjà les déplacements)
  const fade: Transition = reduce ? { duration: 0.2 } : { duration: 0.7, ease: EASE_OUT }
  const spring: Transition = reduce ? { duration: 0.2 } : { type: 'spring', stiffness: 110, damping: 20, mass: 1 }
  const settle: Transition = reduce ? { duration: 0.2 } : { type: 'spring', bounce: 0.32, duration: 0.95 }

  return (
    <section className={['gb-scene', ready ? 'is-ready' : '', failed ? 'is-failed' : ''].filter(Boolean).join(' ')} aria-label="Creating your app" data-beat={beat}>
      <AuroraBackground tone={toneOf(stepIndex)} paused={failed} fluted={fluted} />
      <div className="gb-scene-stage">
        <m.div layout="position" transition={{ layout: settle }} className="gb-scene-copy">
          <div aria-live="polite" aria-atomic="true">
            <div className="gb-scene-stack">
              <AnimatePresence initial={false}>
                <m.h1
                  key={copy.headline}
                  className="gb-scene-headline"
                  data-testid="scene-headline"
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -14 }}
                  transition={fade}
                >
                  {copy.headline}
                </m.h1>
              </AnimatePresence>
            </div>
            <div className="gb-scene-stack">
              <AnimatePresence initial={false}>
                <m.p
                  key={copy.secondary}
                  className="gb-scene-secondary"
                  data-testid="scene-secondary"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ ...fade, delay: reduce ? 0 : 0.08 }}
                >
                  {copy.secondary}
                </m.p>
              </AnimatePresence>
            </div>
          </div>

          <ProgressDots index={Math.max(0, stepIndex)} failed={failed} transition={spring} />

          <AnimatePresence>
            {ready && (
              <m.div key="ready" className="gb-scene-actions" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...fade, delay: reduce ? 0 : 0.35 }}>
                {link ? (
                  <a className="gb-next" href={link} target="_blank" rel="noopener noreferrer">
                    Open my app in GoodBarber
                  </a>
                ) : (
                  <button type="button" className="gb-next" disabled aria-describedby="gb-open-why">
                    Open my app in GoodBarber
                  </button>
                )}
                <Link className="gb-link" to={studioLink}>
                  See how it was built
                </Link>
                {!link && (
                  <span id="gb-open-why" hidden>
                    {demo ? 'This is an example: no real app was created.' : 'The preview link is not available yet.'}
                  </span>
                )}
              </m.div>
            )}
            {failed && (
              <m.div key="failed" className="gb-scene-actions" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={fade}>
                <button type="button" className="gb-next" onClick={onTryAgain}>
                  Try again
                </button>
                <Link className="gb-link" to={studioLink}>
                  See what happened
                </Link>
              </m.div>
            )}
          </AnimatePresence>
        </m.div>

        <m.div layout="position" transition={{ layout: settle }} className="gb-scene-visual">
          <AnimatePresence>
            {beat === 'info' && introName && (
              <m.p
                key="name"
                className="gb-scene-name"
                initial={{ opacity: 0, scale: 0.94, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 1.04, y: -12 }}
                transition={{ ...fade, duration: reduce ? 0.2 : 0.9 }}
              >
                {introName}
              </m.p>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {beat === 'research' &&
              chips.map((chip, index) => {
                const offset = chipOffset(index)
                return (
                  <m.span
                    key={chip.key}
                    className="gb-scene-chip"
                    data-testid="source-chip"
                    initial={{ opacity: 0, scale: 0.85, x: offset.x * 0.7, y: offset.y * 0.7 }}
                    animate={{ opacity: 1, scale: 1, x: offset.x, y: offset.y }}
                    // « se rassemblent » : retour vers le centre en sortant
                    exit={{ opacity: 0, scale: 0.6, x: 0, y: 0, transition: reduce ? { duration: 0.2 } : { duration: 0.6, ease: EASE_OUT } }}
                    transition={{ ...spring, delay: reduce ? 0 : index * 0.22 }}
                  >
                    {chip.label}
                  </m.span>
                )
              })}
          </AnimatePresence>

          <AnimatePresence>
            {showPhone && (
              <m.div
                key="phone"
                className="gb-scene-phone"
                initial={{ opacity: 0, x: 80, scale: 0.97 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.3 } }}
                transition={spring}
              >
                <div className="gb-phone-screen">
                  <AnimatePresence initial={false}>
                    {blueprint && blueprintRef ? (
                      <m.div key={blueprintRef} className="gb-scene-phone-app" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reduce ? 0.2 : 0.9, ease: EASE_OUT }}>
                        <DesignedPreview
                          variant="bare"
                          blueprint={blueprint}
                          blueprintRef={blueprintRef}
                          latestArtifacts={latestArtifacts}
                          fallback={<GbPhonePlaceholder label="We're designing your app…" />}
                        />
                      </m.div>
                    ) : (
                      <m.div key="placeholder" className="gb-scene-phone-app" exit={{ opacity: 0 }} transition={{ duration: 0.4 }}>
                        <GbPhonePlaceholder label="We're designing your app…" />
                      </m.div>
                    )}
                  </AnimatePresence>

                  <AnimatePresence>
                    {beat === 'building' && sections.length > 0 && (
                      <m.ul
                        key="sections"
                        className="gb-scene-sections"
                        aria-label="Your sections"
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 10 }}
                        transition={fade}
                      >
                        {sections.map((label, index) => (
                          <m.li
                            key={label}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ ...spring, delay: reduce ? 0 : 0.25 + index * 0.18 }}
                          >
                            {label}
                          </m.li>
                        ))}
                      </m.ul>
                    )}
                  </AnimatePresence>
                </div>

                <AnimatePresence>
                  {beat === 'review' && progress.waitingReview && (
                    <ReviewCard key="review" runId={runId} reviewId={progress.waitingReview.reviewId} demo={demo} onRelease={onRelease} transition={spring} />
                  )}
                </AnimatePresence>
              </m.div>
            )}
          </AnimatePresence>
        </m.div>
      </div>
    </section>
  )
}

/** Libellés des rubriques, dans l'ordre de la navigation (sinon l'ordre des rubriques). */
function sectionLabels(blueprint: AppBlueprint | null): string[] {
  if (!blueprint) return []
  const items = [...(blueprint.navigation?.items ?? [])].sort((a, b) => a.order - b.order).map((item) => item.label)
  const labels = items.length > 0 ? items : blueprint.sections.map((section) => section.title)
  return [...new Set(labels.filter(Boolean))].slice(0, 6)
}

/** 5 points ; le point courant (allongé, corail) glisse d'un point à l'autre (transform seulement). */
function ProgressDots({ index, failed, transition }: { index: number; failed: boolean; transition: Transition }) {
  const step = CLIENT_STEPS[index] ?? CLIENT_STEPS[0]
  return (
    <div className="gb-scene-dots-wrap">
      <p className="sr-only" data-testid="scene-step">
        Step {index + 1} of {CLIENT_STEPS.length}: {step.label}
        {failed ? ' (stopped)' : ''}
      </p>
      <div className={['gb-scene-dots', failed ? 'is-failed' : ''].filter(Boolean).join(' ')} aria-hidden="true">
        {CLIENT_STEPS.map((item, i) => (
          <span key={item.id} className={['gb-scene-dot', i < index ? 'is-done' : ''].filter(Boolean).join(' ')} />
        ))}
        <m.span className="gb-scene-dot-current" initial={false} animate={{ x: index * 20 }} transition={transition} />
      </div>
    </div>
  )
}

/** Carte de validation (verre dépoli), au-dessus du téléphone ; elle reçoit le focus à son apparition. */
function ReviewCard({ runId, reviewId, demo, onRelease, transition }: { runId: string | null; reviewId: string | null; demo: boolean; onRelease: () => void; transition: Transition }) {
  const ref = useRef<HTMLElement>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    ref.current?.focus()
  }, [])

  const approve = async () => {
    if (demo) {
      onRelease()
      return
    }
    if (!runId) return
    setSending(true)
    setError(null)
    try {
      await approveReview(runId, reviewId)
    } catch {
      setError('We could not send your answer. Please try again.')
    } finally {
      setSending(false)
    }
  }

  return (
    <m.section
      ref={ref}
      tabIndex={-1}
      className="gb-review-card"
      aria-labelledby="gb-review-title"
      aria-describedby="gb-review-text"
      initial={{ opacity: 0, y: -12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, transition: { duration: 0.25 } }}
      transition={transition}
    >
      <h2 className="gb-review-title" id="gb-review-title">
        Your app is ready for review
      </h2>
      <p className="gb-review-text" id="gb-review-text">
        Have a look at the phone, then let us know.
      </p>
      {error && (
        <p className="gb-error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="gb-next" onClick={() => void approve()} disabled={sending}>
        {sending ? 'Sending…' : 'Looks good'}
      </button>
    </m.section>
  )
}

