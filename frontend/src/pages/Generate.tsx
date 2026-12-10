import { useId, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { parseReplaySpeed, useRunEvents } from '../api/events'
import { useArtifactRef } from '../api/hooks'
import { approveReview, launchRun } from '../api/runs'
import { GbFooter, GbPage, GbPhone, GbPhonePlaceholder, StepNumber, type GbStep } from '../components/create/GbLayout'
import { DesignedPreview } from '../components/phone/DesignedPreview'
import { cn } from '../components/ui/cn'
import { useDataSource } from '../data/DataSourceContext'
import { useRunContext } from '../data/runContext'
import { lastPreviewEvent, safePreviewUrl } from '../features/blueprint/preview'
import { CLIENT_STEPS, clientProgress, type ClientProgress } from '../features/create/clientSteps'
import { buildIntakeRequest, EMPTY_FORM, hasErrors, MAX_REFERENCES, validateIntake, type IntakeErrors, type IntakeForm } from '../features/create/intake'
import type { AppBlueprint } from '../types/generated'

const FORM_ID = 'gb-intake-form'

/**
 * Page 2 (`/generate`) : même mise en page que la page 1 ; formulaire (saisie `project-intake`), puis génération
 * en direct sur la même page (étapes client, téléphone avec l'app conçue, validation, fin).
 * Mode Exemples : rejeu du scénario de P10B, en pause sur la validation jusqu'à « Looks good ».
 * Mode API : routes provisoires de api/runs.ts ; le run est porté par l'adresse (`?project=&run=`), comme le Studio.
 */
export default function GeneratePage() {
  const { source } = useDataSource()
  const { projectId, runId: contextRunId } = useRunContext()
  const [params, setParams] = useSearchParams()
  const [form, setForm] = useState<IntakeForm>(EMPTY_FORM)
  // Mode Exemples : la génération démarre à l'envoi. Mode API : dès qu'un run est dans l'adresse.
  const [demoStarted, setDemoStarted] = useState(false)
  const [launching, setLaunching] = useState(false)
  const [launchError, setLaunchError] = useState<string | null>(null)
  const activeRunId = source === 'fixtures' ? (demoStarted ? contextRunId : null) : contextRunId

  const live = useRunEvents(activeRunId, { pauseAtReview: true, initialSpeed: parseReplaySpeed(params.get('replay')) })
  const blueprint = useArtifactRef<AppBlueprint>(live.derived.latestArtifacts.app_blueprint ?? null)
  const progress = useMemo(
    () => clientProgress(live.derived, live.events, { sectionCount: blueprint.data?.sections.length ?? null }),
    [live.derived, live.events, blueprint.data],
  )
  const generating = activeRunId !== null

  const steps: GbStep[] = CLIENT_STEPS.map((step, index) => ({
    label: step.label,
    state: !generating ? (index === 0 ? 'active' : 'pending') : index === progress.currentIndex ? 'active' : index < progress.currentIndex ? 'done' : 'pending',
  }))

  const errors = validateIntake(form)
  const valid = !hasErrors(errors)

  const submit = async (event?: FormEvent) => {
    event?.preventDefault()
    if (!valid || launching) return
    setLaunchError(null)
    if (source === 'fixtures') {
      setDemoStarted(true)
      return
    }
    setLaunching(true)
    try {
      const launched = await launchRun(buildIntakeRequest(form))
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

  return (
    <GbPage
      steps={steps}
      phone={
        <GbPhone>
          {generating && blueprint.data && live.derived.latestArtifacts.app_blueprint ? (
            <DesignedPreview
              variant="bare"
              blueprint={blueprint.data}
              blueprintRef={live.derived.latestArtifacts.app_blueprint}
              latestArtifacts={live.derived.latestArtifacts}
              fallback={<GbPhonePlaceholder label="We're designing your app…" />}
            />
          ) : (
            <GbPhonePlaceholder label={generating ? "We're designing your app…" : 'Send the form to start the generation'} />
          )}
        </GbPhone>
      }
      footer={
        !generating && (
          <GbFooter>
            <button type="submit" form={FORM_ID} className="gb-next" disabled={!valid || launching}>
              {launching ? 'Starting…' : 'Generate my app'}
            </button>
          </GbFooter>
        )
      }
    >
      <div className="gb-topline">
        <Link className="gb-back" to="/">
          ← Back to templates
        </Link>
        {source === 'fixtures' && (
          <span className="gb-demo-badge" title="This page replays an example: no real app is created.">
            Demo data
          </span>
        )}
      </div>
      <section className="gb-intro">
        <h1 className="gb-title">
          Tell us who you are, we'll <b>build</b> your app
        </h1>
        <p className="gb-description">Give us a name, a link or a few references. We'll find what's online about you and create your app.</p>
      </section>

      {generating ? (
        <Generation
          progress={progress}
          runId={activeRunId}
          demo={source === 'fixtures'}
          onRelease={() => live.replay?.release()}
          previewUrl={safePreviewUrl(lastPreviewEvent(live.events)?.url)}
          studioLink={studioLink}
          onTryAgain={tryAgain}
        />
      ) : (
        <IntakeFormView form={form} errors={errors} onChange={setForm} onSubmit={submit} launchError={launchError} />
      )}
    </GbPage>
  )
}

function launchErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === 'not_found') return 'Automatic generation is not available yet on this server. Please try again later.'
  if (error instanceof ApiError && error.code === 'provider_error') return 'We could not reach our service. Check your connection and try again.'
  return 'We could not start the generation. Please try again.'
}

/* ——— Formulaire ——— */

interface IntakeFormViewProps {
  form: IntakeForm
  errors: IntakeErrors
  onChange: (form: IntakeForm) => void
  onSubmit: (event: FormEvent) => void
  launchError: string | null
}

function IntakeFormView({ form, errors, onChange, onSubmit, launchError }: IntakeFormViewProps) {
  const ids = useId()
  // une erreur n'apparaît qu'après la sortie du champ (pas pendant la première saisie)
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const touch = (key: string) => setTouched((current) => (current[key] ? current : { ...current, [key]: true }))
  const anyTouched = Object.keys(touched).length > 0
  const set = (patch: Partial<IntakeForm>) => onChange({ ...form, ...patch })
  const setReference = (index: number, value: string) => set({ references: form.references.map((item, i) => (i === index ? value : item)) })
  const removeReference = (index: number) => {
    const references = form.references.filter((_, i) => i !== index)
    set({ references: references.length > 0 ? references : [''] })
  }

  const websiteError = touched.website ? errors.website : undefined
  const descriptionError = errors.description

  return (
    <form id={FORM_ID} className="gb-form" noValidate onSubmit={onSubmit} aria-label="Tell us who you are">
      {launchError && (
        <p className="gb-form-error" role="alert">
          {launchError}
        </p>
      )}
      <p id={`${ids}-rule`} className={cn(errors.form && anyTouched ? 'gb-form-error' : 'gb-field-hint')} role={errors.form && anyTouched ? 'alert' : undefined}>
        {errors.form && anyTouched ? errors.form : 'Fill in at least your name, your website or one other link.'}
      </p>

      <div className="gb-field">
        <label className="gb-field-label" htmlFor={`${ids}-name`}>
          Name
        </label>
        <p className="gb-field-hint" id={`${ids}-name-hint`}>
          Your organisation, your business or your own name.
        </p>
        <input
          id={`${ids}-name`}
          className="gb-input"
          type="text"
          autoComplete="organization"
          value={form.name}
          aria-describedby={`${ids}-name-hint ${ids}-rule`}
          onChange={(event) => set({ name: event.target.value })}
          onBlur={() => touch('name')}
        />
      </div>

      <div className="gb-field">
        <label className="gb-field-label" htmlFor={`${ids}-description`}>
          Description
        </label>
        <p className="gb-field-hint" id={`${ids}-description-hint`}>
          A few sentences about what you do (optional).
        </p>
        <textarea
          id={`${ids}-description`}
          className="gb-input"
          rows={4}
          value={form.description}
          aria-invalid={descriptionError ? true : undefined}
          aria-describedby={`${ids}-description-hint${descriptionError ? ` ${ids}-description-error` : ''}`}
          onChange={(event) => set({ description: event.target.value })}
        />
        {descriptionError && (
          <p className="gb-error" id={`${ids}-description-error`} role="alert">
            {descriptionError}
          </p>
        )}
      </div>

      <div className="gb-field">
        <label className="gb-field-label" htmlFor={`${ids}-website`}>
          Website
        </label>
        <p className="gb-field-hint" id={`${ids}-website-hint`}>
          Your main website, if you have one.
        </p>
        <input
          id={`${ids}-website`}
          className="gb-input"
          type="url"
          inputMode="url"
          autoComplete="url"
          placeholder="https://www.example.com"
          value={form.website}
          aria-invalid={websiteError ? true : undefined}
          aria-describedby={`${ids}-website-hint${websiteError ? ` ${ids}-website-error` : ''}`}
          onChange={(event) => set({ website: event.target.value })}
          onBlur={() => touch('website')}
        />
        {websiteError && (
          <p className="gb-error" id={`${ids}-website-error`} role="alert">
            {websiteError}
          </p>
        )}
      </div>

      <fieldset className="gb-field">
        <legend className="gb-field-label" style={{ float: 'left', width: '100%' }}>
          Other references
        </legend>
        <p className="gb-field-hint" id={`${ids}-refs-hint`}>
          Social media pages, directory listings, articles about you…
        </p>
        <ul className="gb-refs">
          {form.references.map((value, index) => {
            const key = `ref-${index}`
            const error = touched[key] ? errors.references[index] : undefined
            const inputId = `${ids}-ref-${index}`
            return (
              <li key={index}>
                <div className="gb-ref-row">
                  <label className="sr-only" htmlFor={inputId}>
                    Reference {index + 1}
                  </label>
                  <input
                    id={inputId}
                    className="gb-input"
                    type="url"
                    inputMode="url"
                    placeholder="https://"
                    value={value}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={`${ids}-refs-hint${error ? ` ${inputId}-error` : ''}`}
                    onChange={(event) => setReference(index, event.target.value)}
                    onBlur={() => touch(key)}
                  />
                  {(form.references.length > 1 || value) && (
                    <button type="button" className="gb-icon-btn" aria-label={`Remove reference ${index + 1}`} onClick={() => removeReference(index)}>
                      ×
                    </button>
                  )}
                </div>
                {error && (
                  <p className="gb-error" id={`${inputId}-error`} role="alert">
                    {error}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
        <button
          type="button"
          className="gb-add-ref"
          disabled={form.references.length >= MAX_REFERENCES}
          onClick={() => set({ references: [...form.references, ''] })}
        >
          + Add a reference
        </button>
      </fieldset>
    </form>
  )
}

/* ——— Génération en direct ——— */

interface GenerationProps {
  progress: ClientProgress
  runId: string | null
  demo: boolean
  onRelease: () => void
  previewUrl: string | null
  studioLink: string
  onTryAgain: () => void
}

function Generation({ progress, runId, demo, onRelease, previewUrl, studioLink, onTryAgain }: GenerationProps) {
  return (
    <div>
      <div aria-live="polite">
        {progress.waitingReview && <ReviewCard runId={runId} reviewId={progress.waitingReview.reviewId} demo={demo} onRelease={onRelease} />}
        {progress.completed && <DoneCard demo={demo} previewUrl={previewUrl} studioLink={studioLink} />}
        {progress.failed && (
          <section className="gb-callout is-error" aria-labelledby="gb-failed-title">
            <h2 className="gb-callout-title" id="gb-failed-title">
              Something went wrong
            </h2>
            <p className="gb-callout-text">We could not finish creating your app. Nothing was published. You can try again.</p>
            <div className="gb-callout-actions">
              <button type="button" className="gb-next" onClick={onTryAgain}>
                Try again
              </button>
              <Link className="gb-link" to={studioLink}>
                See what happened
              </Link>
            </div>
          </section>
        )}
      </div>
      <ol className="gb-progress" aria-label="Progress">
        {progress.steps.map((step, index) => (
          <li
            key={step.id}
            className={cn('gb-progress-item', `is-${step.status}`)}
            aria-current={step.status === 'active' ? 'step' : undefined}
            data-testid={`progress-${step.id}`}
            data-status={step.status}
          >
            <StepNumber number={index + 1} />
            <div className="gb-progress-body">
              <span className="gb-progress-label">{step.label}</span>
              <p className="gb-progress-headline">{step.headline}</p>
              {step.details.length > 0 && (
                <ul className="gb-progress-details">
                  {step.details.map((detail) => (
                    <li key={detail}>{detail}</li>
                  ))}
                </ul>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

function ReviewCard({ runId, reviewId, demo, onRelease }: { runId: string | null; reviewId: string | null; demo: boolean; onRelease: () => void }) {
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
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
    <section className="gb-callout" aria-labelledby="gb-review-title">
      <h2 className="gb-callout-title" id="gb-review-title">
        Your app is ready for review
      </h2>
      <p className="gb-callout-text">Have a look at the phone. Nothing is created in GoodBarber until you say so.</p>
      {error && (
        <p className="gb-error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="gb-next" onClick={() => void approve()} disabled={sending}>
        {sending ? 'Sending…' : 'Looks good'}
      </button>
    </section>
  )
}

function DoneCard({ demo, previewUrl, studioLink }: { demo: boolean; previewUrl: string | null; studioLink: string }) {
  // Mode Exemples : le lien d'aperçu du scénario est fictif ; aucune app réelle n'a été créée.
  const link = demo ? null : previewUrl
  const explanation = demo ? 'This is an example: no real app was created.' : 'The preview link is not available yet.'
  return (
    <section className="gb-callout" aria-labelledby="gb-done-title">
      <h2 className="gb-callout-title" id="gb-done-title">
        Your app has been created in GoodBarber
      </h2>
      <div className="gb-callout-actions">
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
      </div>
      {!link && (
        <p className="gb-callout-text" id="gb-open-why">
          {explanation}
        </p>
      )}
    </section>
  )
}
