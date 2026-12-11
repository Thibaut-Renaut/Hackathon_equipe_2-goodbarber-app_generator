import { AnimatePresence, domMax, LazyMotion, m, MotionConfig, useReducedMotion } from 'motion/react'
import { useMemo, useState, type ReactNode } from 'react'
import { devPreviews } from '../features/create/capabilities'
import { useQuery } from '@tanstack/react-query'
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
import { DataSourceProvider, useDataSource } from '../data/DataSourceContext'
import { DEMO_MODE, DEMO_REPLAY_SPEED } from '../data/demoMode'
import { EXAMPLE_SCENARIO } from '../data/exampleScenario'
import { loadRecordedRun, RecordedRunContext, useRecordedRun } from '../data/recordedRun'
import { deriveRunState } from '../features/run/derive'
import { useRunContext } from '../data/runContext'
import { lastPreviewEvent, safePreviewUrl } from '../features/blueprint/preview'
import { clientProgress } from '../features/create/clientSteps'
import { buildIntakeRequest, normalizeUrl, type IntakeForm } from '../features/create/intake'
import { introName } from '../features/create/scene'
import { COPY } from '../features/create/copy'
import { formReady, RECAP_STEP } from '../features/create/steps'
import { tween } from '../features/create/motionTokens'
import type { AppBlueprint, GoodbarberSyncPlan } from '../types/generated'

/** Formulaire vide de la page : les références sont des pastilles (aucune ligne vide à l'avance). */
const INITIAL_FORM: IntakeForm = { name: '', description: '', website: '', references: [] }

/**
 * Page 2 (`/generate`, P10E) : formulaire sur un seul écran, puis scène de génération animée (GenerationScene).
 * P10F : pendant la génération, l'app s'assemble dans le téléphone avec les données réelles du run.
 * P10G : formulaire en une question à la fois (OneStepForm : titre, StepInput, points, récapitulatif) sur un
 * cylindre d'apps GoodBarber ; description obligatoire.
 * Mode Exemples : rejeu du scénario de P10B, en pause sur la validation jusqu'à « Looks good ».
 * Mode API : routes provisoires de api/runs.ts ; le run est porté par l'adresse (`?project=&run=`), comme le Studio.
 * Mode démo (`VITE_DEMO=true`, data/demoMode.ts) : le formulaire rejoue la génération enregistrée en x2.
 * Paramètres d'affichage : `?replay=instant|x4|x2|x1` (mode Exemples) ;
 * en développement (P10I) : `?capabilities=email` (champ e-mail simulé), `?qr=https://…` (QR code de l'app).
 * motion (LazyMotion + domMax : transitions de layout et d'élément partagé) n'est chargé qu'avec cette page.
 */
export default function GeneratePage() {
  const [params] = useSearchParams()
  const { source } = useDataSource()
  const example = params.get('examples')
  const incomplete = import.meta.env.DEV && example === 'corsica-ferries-incomplete' && params.get('view') === 'final'
  const recorded = incomplete || example === 'corsica-ferries-final' || (DEMO_MODE.enabled && !example) ||
    (source === 'fixtures' && !example && EXAMPLE_SCENARIO.current === 'corsica-ferries-final')
  const recording = useQuery({
    queryKey: ['recorded-generation', incomplete],
    queryFn: () => loadRecordedRun(incomplete),
    enabled: recorded,
    staleTime: Infinity,
  })
  if (!recorded) return <Generate />
  if (!recording.data) return <p role="status">{recording.isError ? COPY.header.recordingError : COPY.header.loadingRecording}</p>
  return (
    <DataSourceProvider initial="fixtures">
      <RecordedRunContext.Provider value={recording.data}><Generate key={recording.data.run.run_id} /></RecordedRunContext.Provider>
    </DataSourceProvider>
  )
}

function Generate() {
  useGbRootClass()
  const { source } = useDataSource()
  const { projectId, runId: contextRunId } = useRunContext()
  const [params, setParams] = useSearchParams()
  const recording = useRecordedRun()
  const urlSpeed = parseReplaySpeed(params.get('replay'))
  // mode démo : rejeu en x2 après le formulaire (sans pause sur la validation)
  const speed = urlSpeed ?? (DEMO_MODE.enabled && recording ? DEMO_REPLAY_SPEED : undefined)
  const direct = import.meta.env.DEV && Boolean(recording) && params.get('view') === 'final'
  const [form, setForm] = useState<IntakeForm>(INITIAL_FORM)
  // Mode Exemples : la génération démarre à l'envoi. Mode API : dès qu'un run est dans l'adresse.
  const [demoStarted, setDemoStarted] = useState(false)
  const [launching, setLaunching] = useState(false)
  const [launchError, setLaunchError] = useState<string | null>(null)
  const started = demoStarted || direct || Boolean(recording && urlSpeed)
  const activeRunId = source === 'fixtures' && !started ? null : contextRunId

  const live = useRunEvents(direct ? null : activeRunId, {
    scenario: recording?.events,
    pauseAtReview: !recording || !speed,
    initialSpeed: speed,
  })
  const events = direct && recording ? recording.events : live.events
  const derived = useMemo(() => direct ? deriveRunState(events) : live.derived, [direct, events, live.derived])
  const blueprintRef = derived.latestArtifacts.app_blueprint ?? null
  const blueprint = useArtifactRef<AppBlueprint>(blueprintRef)
  const progress = useMemo(
    () => clientProgress(derived, events, { sectionCount: blueprint.data?.sections.length ?? null }),
    [derived, events, blueprint.data],
  )
  const generating = activeRunId !== null
  const previewEvent = events.findLast(event => event.type === 'preview_updated')
  const plan = useArtifactRef<GoodbarberSyncPlan>(source === 'api' && progress.completed ? derived.latestArtifacts.goodbarber_sync_plan : null)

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
  const dev = useMemo(() => devPreviews(params), [params])

  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        <div className={['gb-create', 'gb-gen', generating ? 'is-generating' : ''].filter(Boolean).join(' ')}>
          <GbHeader
            right={
              <div className="gb-gen-header-right">
                {source === 'fixtures' && (
                  <span className="gb-demo-badge" title="Cette page rejoue un exemple : aucune app réelle n’est créée.">
                    {COPY.header.demoBadge}
                  </span>
                )}
                <Link className="gb-back" to="/">
                  {COPY.header.back}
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
                    sources={derived.liveSources}
                    blueprint={blueprint.data ?? null}
                    blueprintRef={blueprint.data ? blueprintRef : null}
                    latestArtifacts={derived.latestArtifacts}
                    skipAssembly={direct || Boolean(recording && speed === 'instant')}
                    partialSummary={direct && recording?.run.status === 'stopped'}
                    captureCount={typeof previewEvent?.data?.screenshots === 'number' ? previewEvent.data.screenshots : undefined}
                    openReviews={derived.interventions.filter(review => review.status === 'waiting').map(review => review.message)}
                    introName={introName(form.name, normalizeUrl(form.website))}
                    runId={activeRunId}
                    demo={source === 'fixtures'}
                    onRelease={() => live.replay?.release()}
                    events={events}
                    replaySpeed={speed}
                    devPreviews={dev}
                    previewUrl={safePreviewUrl(lastPreviewEvent(events)?.url) ?? safePreviewUrl(plan.data?.preview?.preview_url)}
                    studioLink={studioLink}
                    onTryAgain={tryAgain}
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
    <m.div className="gb-gen-view" exit={{ opacity: 0, y: -16 }} transition={tween('base', Boolean(reduce))}>
      {children}
    </m.div>
  )
}

function SceneEnter({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion()
  return (
    <m.div className="gb-gen-view" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={tween('slow', Boolean(reduce))}>
      {children}
    </m.div>
  )
}

function launchErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === 'not_found') return COPY.form.launchErrors.notFound
  if (error instanceof ApiError && error.code === 'provider_error') return COPY.form.launchErrors.unreachable
  return COPY.form.launchErrors.other
}
