import { AnimatePresence, domMax, LazyMotion, m, MotionConfig, useReducedMotion } from 'motion/react'
import { useId, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { parseReplaySpeed, useRunEvents } from '../api/events'
import { useArtifactRef } from '../api/hooks'
import { launchRun } from '../api/runs'
import { FormPhone } from '../components/create/FormPhone'
import { GbHeader } from '../components/create/GbLayout'
import { GenerationScene } from '../components/create/GenerationScene'
import { TagInput } from '../components/create/TagInput'
import { useGbRootClass } from '../components/create/useGbRootClass'
import '../components/create/generate.css'
import { useDataSource } from '../data/DataSourceContext'
import { useRunContext } from '../data/runContext'
import { lastPreviewEvent, safePreviewUrl } from '../features/blueprint/preview'
import { clientProgress, verifiedChanges } from '../features/create/clientSteps'
import { buildIntakeRequest, hasErrors, MAX_REFERENCES, normalizeUrl, validateIntake, type IntakeErrors, type IntakeForm } from '../features/create/intake'
import { introName, siteDomain } from '../features/create/scene'
import type { AppBlueprint } from '../types/generated'

/** Formulaire vide de la page : les références sont des pastilles (aucune ligne vide à l'avance). */
const INITIAL_FORM: IntakeForm = { name: '', description: '', website: '', references: [] }

/** Formulaire validé et envoyé : le texte en cours de saisie du champ à étiquettes compte comme une référence. */
const withDraft = (form: IntakeForm, draft: string): IntakeForm => (draft.trim() ? { ...form, references: [...form.references, draft] } : form)

/**
 * Page 2 (`/generate`, P10E) : formulaire sur un seul écran, puis scène de génération animée (GenerationScene).
 * P10F : iPhone réaliste à droite du formulaire (FormPhone : apps GoodBarber, puis le nom saisi en direct) ; pendant
 * la génération, l'app s'assemble dans le téléphone avec les données réelles du run.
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
  const [draft, setDraft] = useState('')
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

  const submitted = withDraft(form, draft)
  const errors = validateIntake(submitted)
  const valid = !hasErrors(errors)

  const submit = async (event?: FormEvent) => {
    event?.preventDefault()
    if (!valid || launching) return
    setLaunchError(null)
    // le lien en cours de saisie devient une pastille : « Try again » retrouve le formulaire tel qu'envoyé
    setForm(submitted)
    setDraft('')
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
                  <IntakeFormView
                    form={form}
                    draft={draft}
                    errors={errors}
                    valid={valid}
                    launching={launching}
                    launchError={launchError}
                    onChange={setForm}
                    onDraftChange={setDraft}
                    onSubmit={submit}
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

/* ——— Formulaire ——— */

interface IntakeFormViewProps {
  form: IntakeForm
  draft: string
  errors: IntakeErrors
  valid: boolean
  launching: boolean
  launchError: string | null
  onChange: (form: IntakeForm) => void
  onDraftChange: (draft: string) => void
  onSubmit: (event: FormEvent) => void
}

function IntakeFormView({ form, draft, errors, valid, launching, launchError, onChange, onDraftChange, onSubmit }: IntakeFormViewProps) {
  const ids = useId()
  // une erreur n'apparaît qu'après la sortie du champ (pas pendant la première saisie)
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const touch = (key: string) => setTouched((current) => (current[key] ? current : { ...current, [key]: true }))
  const anyTouched = Object.keys(touched).length > 0
  const set = (patch: Partial<IntakeForm>) => onChange({ ...form, ...patch })

  /** Ajoute chaque adresse du texte qui passe la validation (mêmes règles) ; le reste reste dans le champ. */
  const commit = (text: string) => {
    touch('references')
    const references = [...form.references]
    const rest: string[] = []
    for (const piece of text.split(/[\s,;]+/).filter(Boolean)) {
      const candidate = { ...form, references: [...references, piece] }
      const error = validateIntake(candidate).references.at(-1)
      if (!error && references.length < MAX_REFERENCES) references.push(normalizeUrl(piece) ?? piece)
      else rest.push(piece)
    }
    set({ references })
    onDraftChange(rest.join(' '))
  }

  const websiteError = touched.website ? errors.website : undefined
  const formError = errors.form && anyTouched ? errors.form : undefined
  // erreurs des références : celle du texte en cours (dernière), sinon celle d'une pastille (doublon du site)
  const draftError = draft.trim() && touched.references ? errors.references.at(-1) : undefined
  const tagErrors = errors.references.slice(0, form.references.length)
  const invalidTags = new Set(tagErrors.flatMap((error, index) => (error ? [index] : [])))
  const referencesError = draftError ?? tagErrors.find(Boolean)
  const descriptionError = errors.description

  return (
    <div className="gb-gen-form-view">
      <div className="gb-gen-form-col">
        <h1 className="gb-gen-title">
          Tell us who <b>you</b> are
        </h1>
        <p className="gb-gen-intro">Give us a name, a website or a few links: we'll find you online and build your app.</p>

        <form className="gb-gen-form" noValidate onSubmit={onSubmit} aria-label="Tell us who you are">
          <div className="gb-gen-row">
            <div className="gb-field gb-gen-field">
              <label className="gb-field-label" htmlFor={`${ids}-name`}>
                Name
              </label>
              <input
                id={`${ids}-name`}
                className="gb-input"
                type="text"
                autoComplete="organization"
                placeholder="Your business or your own name"
                value={form.name}
                aria-describedby={`${ids}-rule`}
                onChange={(event) => set({ name: event.target.value })}
                onBlur={() => touch('name')}
              />
              <FieldMessage id={`${ids}-name-msg`} />
            </div>
            <div className="gb-field gb-gen-field">
              <label className="gb-field-label" htmlFor={`${ids}-website`}>
                Website
              </label>
              <input
                id={`${ids}-website`}
                className="gb-input"
                type="url"
                inputMode="url"
                autoComplete="url"
                placeholder="www.example.com"
                value={form.website}
                aria-invalid={websiteError ? true : undefined}
                aria-describedby={websiteError ? `${ids}-website-msg` : undefined}
                onChange={(event) => set({ website: event.target.value })}
                onBlur={() => touch('website')}
              />
              <FieldMessage id={`${ids}-website-msg`} error={websiteError} />
            </div>
          </div>

          <div className="gb-field gb-gen-field">
            <label className="gb-field-label" htmlFor={`${ids}-description`}>
              Description <span className="gb-gen-optional">(optional)</span>
            </label>
            <textarea
              id={`${ids}-description`}
              className="gb-input gb-gen-textarea"
              rows={3}
              placeholder="A few sentences about what you do"
              value={form.description}
              aria-invalid={descriptionError ? true : undefined}
              aria-describedby={descriptionError ? `${ids}-description-msg` : undefined}
              onChange={(event) => set({ description: event.target.value })}
            />
            <FieldMessage id={`${ids}-description-msg`} error={descriptionError} />
          </div>

          <div className="gb-field gb-gen-field">
            <label className="gb-field-label" htmlFor={`${ids}-refs`}>
              Other references <span className="gb-gen-optional">(social pages, listings, articles)</span>
            </label>
            <TagInput
              id={`${ids}-refs`}
              tags={form.references}
              draft={draft}
              onDraftChange={onDraftChange}
              onCommit={commit}
              onRemove={(index) => set({ references: form.references.filter((_, i) => i !== index) })}
              invalidIndexes={invalidTags}
              invalid={Boolean(referencesError)}
              disabled={form.references.length >= MAX_REFERENCES}
              placeholder="Paste a link, then press Enter"
              describedBy={`${ids}-refs-help${referencesError ? ` ${ids}-refs-msg` : ''}`}
            />
            <span id={`${ids}-refs-help`} className="sr-only">
              Press Enter or comma to add a link. Press Backspace in the empty field to remove the last one.
            </span>
            <FieldMessage id={`${ids}-refs-msg`} error={referencesError} />
          </div>

          <div className="gb-gen-actions">
            <button type="submit" className="gb-next" disabled={!valid || launching}>
              {launching ? 'Starting…' : 'Generate my app'}
            </button>
            <p className="gb-gen-actions-msg" id={`${ids}-rule`}>
              {launchError ? <span role="alert">{launchError}</span> : formError ? <span role="alert">{formError}</span> : null}
            </p>
          </div>
        </form>
      </div>
      <aside className="gb-gen-form-phone" aria-label="App preview">
        <FormPhone name={form.name} domain={siteDomain(normalizeUrl(form.website))} />
      </aside>
    </div>
  )
}

/** Ligne de message réservée sous le champ : l'apparition d'une erreur ne fait pas grandir la page. */
function FieldMessage({ id, error }: { id: string; error?: string }) {
  return (
    <p className="gb-gen-msg" id={id}>
      {error && <span role="alert">{error}</span>}
    </p>
  )
}
