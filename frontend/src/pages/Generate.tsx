import { AnimatePresence, domMax, LazyMotion, m, MotionConfig, useReducedMotion } from 'motion/react'
import { useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { parseReplaySpeed, useRunEvents } from '../api/events'
import { useArtifactRef } from '../api/hooks'
import { launchRun } from '../api/runs'
import { GbHeader } from '../components/create/GbLayout'
import { GenerationScene } from '../components/create/GenerationScene'
import { OneStepForm } from '../components/create/OneStepForm'
import { useGbRootClass } from '../components/create/useGbRootClass'
import '../components/create/generate.css'
import { useDataSource } from '../data/DataSourceContext'
import { useRunContext } from '../data/runContext'
import { lastPreviewEvent, safePreviewUrl } from '../features/blueprint/preview'
import { clientProgress, verifiedChanges } from '../features/create/clientSteps'
import { buildIntakeRequest, normalizeUrl, type IntakeForm } from '../features/create/intake'
import { introName } from '../features/create/scene'
import { formReady, RECAP_STEP } from '../features/create/steps'
import type { AppBlueprint } from '../types/generated'

/** Formulaire vide de la page : les références sont des pastilles (aucune ligne vide à l'avance). */
const INITIAL_FORM: IntakeForm = { name: '', description: '', website: '', references: [] }

/**
 * Page 2 (`/generate`, P10E) : formulaire sur un seul écran, puis scène de génération animée (GenerationScene).
 * P10F : pendant la génération, l'app s'assemble dans le téléphone avec les données réelles du run.
 * P10G : formulaire en une question à la fois (OneStepForm : titre, VanishInput, points, récapitulatif) sur un
 * cylindre d'apps GoodBarber ; description obligatoire.
 * Mode Exemples : rejeu du scénario de P10B, en pause sur la validation jusqu'à « Looks good ».
 * Mode API : routes provisoires de api/runs.ts ; le run est porté par l'adresse (`?project=&run=`), comme le Studio.
 * Paramètres d'affichage : `?replay=instant|x4|x1` (mode Exemples), `?aurora=fluted|flat` (force l'effet du fond).
 * motion (LazyMotion + domMax : transitions de layout et d'élément partagé) n'est chargé qu'avec cette page.
 */
export default function GeneratePage() {
  useGbRootClass()
  const { source } = useDataSource()
  const { projectId, runId: contextRunId } = useRunContext()
  const [params, setParams] = useSearchParams()
  const [form, setForm] = useState<IntakeForm>(INITIAL_FORM)
  // Mode Exemples : la génération démarre à l'envoi. Mode API : dès qu'un run est dans l'adresse.
  const [demoStarted, setDemoStarted] = useState(false)
  const [launching, setLaunching] = useState(false)
  const [launchError, setLaunchError] = useState<string | null>(null)
  const activeRunId = source === 'fixtures' ? (demoStarted ? contextRunId : null) : contextRunId

  const live = useRunEvents(activeRunId, { pauseAtReview: true, initialSpeed: parseReplaySpeed(params.get('replay')) })
  const blueprintRef = live.derived.latestArtifacts.app_blueprint ?? null
  const blueprint = useArtifactRef<AppBlueprint>(blueprintRef)
  const progress = useMemo(
    () => clientProgress(live.derived, live.events, { sectionCount: blueprint.data?.sections.length ?? null }),
    [live.derived, live.events, blueprint.data],
  )
  const generating = activeRunId !== null
  const syncCount = useMemo(() => verifiedChanges(live.events), [live.events])

  const submit = async (submitted: IntakeForm) => {
    if (!formReady(submitted) || launching) return
    setLaunchError(null)
    // « Try again » retrouve le formulaire tel qu'envoyé (sur le récapitulatif)
    setForm(submitted)
    if (source === 'fixtures') {
      setDemoStarted(true)
      return
    }
    setLaunching(true)
    try {
      const launched = await launchRun(buildIntakeRequest(submitted))
      setParams((current) => {
        const next = new URLSearchParams(current)
        next.set('project', launched.projectId)
        next.set('run', launched.runId)
        return next
      })
    } catch (error) {
      setLaunchError(launchErrorMessage(error))
    } finally {
      setLaunching(false)
    }
  }

  const tryAgain = () => {
    setDemoStarted(false)
    setParams((current) => {
      const next = new URLSearchParams(current)
      next.delete('project')
      next.delete('run')
      return next
    })
  }

  const studioLink = source === 'fixtures' ? '/studio?replay=instant' : `/studio?${new URLSearchParams({ project: projectId ?? '', run: activeRunId ?? '' })}`
  const aurora = params.get('aurora')

  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        <div className={['gb-create', 'gb-gen', generating ? 'is-generating' : ''].filter(Boolean).join(' ')}>
          <GbHeader
            right={
              <div className="gb-gen-header-right">
                {source === 'fixtures' && (
                  <span className="gb-demo-badge" title="This page replays an example: no real app is created.">
                    Demo data
                  </span>
                )}
                <Link className="gb-back" to="/">
                  ← Back to templates
                </Link>
              </div>
            }
          />
          <main className="gb-gen-main">
            <AnimatePresence mode="wait" initial={false}>
              {generating ? (
                <SceneEnter key="scene">
                  <GenerationScene
                    progress={progress}
                    sources={live.derived.liveSources}
                    blueprint={blueprint.data ?? null}
                    blueprintRef={blueprint.data ? blueprintRef : null}
                    latestArtifacts={live.derived.latestArtifacts}
                    introName={introName(form.name, normalizeUrl(form.website))}
                    syncCount={syncCount}
                    runId={activeRunId}
                    demo={source === 'fixtures'}
                    onRelease={() => live.replay?.release()}
                    previewUrl={safePreviewUrl(lastPreviewEvent(live.events)?.url)}
                    studioLink={studioLink}
                    onTryAgain={tryAgain}
                    fluted={aurora === 'fluted' ? true : aurora === 'flat' ? false : undefined}
                  />
                </SceneEnter>
              ) : (
                <FormLeave key="form">
                  <OneStepForm
                    form={form}
                    onChange={setForm}
                    initialStep={formReady(form) ? RECAP_STEP : 0}
                    launching={launching}
                    launchError={launchError}
                    onSubmit={(submitted) => void submit(submitted)}
                  />
                </FormLeave>
              )}
            </AnimatePresence>
          </main>
        </div>
      </MotionConfig>
    </LazyMotion>
  )
}

/** Le formulaire se replie (fondu + léger déplacement vers le haut) avant l'entrée de la scène. */
function FormLeave({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion()
  return (
    <m.div className="gb-gen-view" exit={{ opacity: 0, y: -24, scale: 0.985 }} transition={reduce ? { duration: 0.15 } : { duration: 0.45, ease: [0.4, 0, 0.2, 1] }}>
      {children}
    </m.div>
  )
}

function SceneEnter({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion()
  return (
    <m.div className="gb-gen-view" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0.2 : 0.6 }}>
      {children}
    </m.div>
  )
}

function launchErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === 'not_found') return 'Automatic generation is not available yet on this server.'
  if (error instanceof ApiError && error.code === 'provider_error') return 'We could not reach our service. Check your connection.'
  return 'We could not start the generation. Please try again.'
}
