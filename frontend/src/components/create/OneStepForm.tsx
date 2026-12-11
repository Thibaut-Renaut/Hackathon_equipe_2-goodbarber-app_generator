import { AnimatePresence, m, useReducedMotion } from 'motion/react'
import { useEffect, useId, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import { MAX_REFERENCES, type IntakeForm } from '../../features/create/intake'
import { commitLinks, firstInvalidStep, FORM_STEPS, formReady, RECAP_STEP, RECAP_TITLE, recapValue, stepAnnouncement, stepError, stepValue } from '../../features/create/steps'
import { CylinderBackground } from './CylinderBackground'
import { StepInput } from './StepInput'
import { tween } from '../../features/create/motionTokens'

export interface OneStepFormProps {
  form: IntakeForm
  onChange: (form: IntakeForm) => void
  /** Étape affichée au montage (le récapitulatif quand on revient d'une génération avec un formulaire complet). */
  initialStep: number
  launching: boolean
  launchError: string | null
  /** « Create my app » : même lancement qu'avant (formulaire complet et valide). */
  onSubmit: (form: IntakeForm) => void
}

const SEPARATORS = /[\s,;]+/
const display = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '')

/**
 * Formulaire de /generate en une question à la fois (P10G) : grand titre (question de l'étape, sert d'étiquette),
 * champ StepInput, points d'avancement ; puis récapitulatif et « Create my app ». Fond : cylindre d'apps.
 * Les réponses sont gardées par la page ; revenir sur une étape (Back, points, récapitulatif) les conserve.
 */
export function OneStepForm({ form, onChange, initialStep, launching, launchError, onSubmit }: OneStepFormProps) {
  const ids = useId()
  const reduce = Boolean(useReducedMotion())
  const [step, setStep] = useState(initialStep)
  const [reached, setReached] = useState(initialStep)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const createRef = useRef<HTMLButtonElement>(null)
  const current = FORM_STEPS[step]

  // à chaque étape, le focus va au champ (ou au bouton principal du récapitulatif)
  useEffect(() => {
    if (step === RECAP_STEP) createRef.current?.focus()
    else inputRef.current?.focus()
  }, [step])

  const goTo = (target: number) => {
    setError(null)
    setStep(target)
    setReached((value) => Math.max(value, target))
  }

  const fail = (message: string) => {
    setError(message)
    inputRef.current?.focus()
  }

  /** Avant d'avancer : l'étape doit être valable ; pour les liens, le texte en cours devient une pastille. */
  const leaveCurrent = (): IntakeForm | null => {
    if (!current) return form
    if (current.id === 'links') {
      if (!draft.trim()) return form
      const { references, rest, error: linkError } = commitLinks(form, draft)
      const next = { ...form, references }
      onChange(next)
      setDraft(rest)
      if (linkError) {
        fail(linkError)
        return null
      }
      return next
    }
    const message = stepError(current.id, form)
    if (message) {
      fail(message)
      return null
    }
    return form
  }

  const goForward = (target: number) => {
    if (leaveCurrent()) goTo(target)
  }

  const submitStep = (): (() => void) | null => {
    if (!current) return null
    if (current.id === 'links') {
      if (!draft.trim()) {
        goTo(step + 1)
        return null
      }
      const { references, rest, error: linkError } = commitLinks(form, draft)
      if (linkError) {
        // les adresses valables du texte sont ajoutées, le reste reste dans le champ avec le message
        onChange({ ...form, references })
        setDraft(rest)
        fail(linkError)
        return null
      }
      return () => {
        onChange({ ...form, references })
        setDraft('')
      }
    }
    const message = stepError(current.id, form)
    if (message) {
      fail(message)
      return null
    }
    const advance = () => goTo(step + 1)
    if (!stepValue(current.id, form, draft).trim()) {
      advance()
      return null
    }
    return advance
  }

  const setValue = (value: string) => {
    if (error) setError(null)
    if (!current) return
    if (current.id === 'links') setDraft(value)
    else onChange({ ...form, [current.id]: value })
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (current?.id !== 'links') return
    if (event.key === ',') {
      event.preventDefault()
      if (draft.trim()) {
        const next = submitStep()
        next?.()
      }
    } else if (event.key === 'Backspace' && !draft && form.references.length > 0) {
      event.preventDefault()
      onChange({ ...form, references: form.references.slice(0, -1) })
    }
  }

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    if (current?.id !== 'links') return
    const text = event.clipboardData.getData('text')
    if (!SEPARATORS.test(text.trim())) return
    event.preventDefault()
    const { references, rest, error: linkError } = commitLinks(form, `${draft} ${text}`)
    onChange({ ...form, references })
    setDraft(rest)
    if (linkError) fail(linkError)
  }

  const create = () => {
    const invalid = firstInvalidStep(form)
    if (invalid !== null) {
      setStep(invalid)
      setError(stepError(FORM_STEPS[invalid].id, form) ?? null)
      return
    }
    if (formReady(form)) onSubmit(form)
  }

  // l'ancien titre et le nouveau se croisent : le champ est toujours nommé par le titre de l'étape en cours
  const titleId = `${ids}-title-${step}`
  const messageId = `${ids}-msg`
  const hintId = `${ids}-hint`
  const fullLinks = Boolean(current?.multiple) && form.references.length >= MAX_REFERENCES
  const message = error ?? (fullLinks ? `Vous pouvez ajouter jusqu’à ${MAX_REFERENCES} liens.` : current?.hint && !(current.multiple && form.references.length > 0) ? current.hint : null)
  const titleTransition = tween('base', reduce)
  const titleMotion = reduce ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } } : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -18 } }

  const nav = (
    <div className="gb-onestep-nav">
      <div className="gb-onestep-nav-side">
        {step > 0 && (
          <button type="button" className="gb-onestep-link" onClick={() => goTo(step - 1)}>
            ← Retour
          </button>
        )}
      </div>
      <StepDots step={step} reached={reached} onSelect={(target) => (target < step ? goTo(target) : goForward(target))} reduce={reduce} />
      <div className="gb-onestep-nav-side is-end">
        {current?.multiple && (
          <button type="button" className="gb-onestep-link" onClick={() => goForward(step + 1)}>
            {form.references.length > 0 || draft.trim() ? 'Continuer →' : 'Passer →'}
          </button>
        )}
      </div>
    </div>
  )

  return (
    <div className="gb-onestep">
      <CylinderBackground />
      <div className="gb-onestep-veil" aria-hidden="true" />
      <div className="gb-onestep-center">
        <p className="sr-only" aria-live="polite" data-testid="step-announcement">
          {stepAnnouncement(step)}
        </p>
        <div className="gb-onestep-title-wrap">
          <AnimatePresence initial={false}>
            <m.h1 key={step} id={titleId} className="gb-onestep-title" {...titleMotion} transition={titleTransition}>
              {current ? current.title : RECAP_TITLE}
            </m.h1>
          </AnimatePresence>
        </div>

        {/* le titre et le champ ne bougent pas : tout ce qui apparaît dessous a une place réservée */}
        <div className="gb-onestep-stage">
          {current ? (
            <>
              <StepInput
                id={`${ids}-field`}
                labelledBy={titleId}
                inputRef={inputRef}
                value={stepValue(current.id, form, draft)}
                onValueChange={setValue}
                placeholders={current.placeholders}
                onSubmit={submitStep}
                submitLabel={current.multiple ? 'Ajouter ce lien' : 'Question suivante'}
                type={current.input.type}
                inputMode={current.input.inputMode}
                autoComplete={current.input.autoComplete}
                invalid={Boolean(error)}
                describedBy={[message ? messageId : '', current.multiple ? hintId : ''].filter(Boolean).join(' ') || undefined}
                onKeyDown={onKeyDown}
                onPaste={onPaste}
              />
              <div className="gb-onestep-under" data-testid="under-field">
                <p className={['gb-onestep-msg', error ? 'is-error' : ''].filter(Boolean).join(' ')} id={messageId}>
                  {error ? <span role="alert">{error}</span> : message}
                </p>
                {nav}
                <div className="gb-onestep-tags-slot">
                  {current.multiple && (
                    <span id={hintId} className="sr-only">
                      Appuyez sur Entrée ou sur la virgule pour ajouter un lien. Entrée dans le champ vide pour continuer, Retour arrière dans le champ vide pour retirer le dernier lien.
                    </span>
                  )}
                  {current.multiple && form.references.length > 0 && (
                    <ul className="gb-onestep-tags" aria-label="Liens ajoutés">
                      {form.references.map((tag, index) => (
                        <li key={tag} className="gb-tag" title={tag}>
                          <span className="gb-tag-text">{display(tag)}</span>
                          <button
                            type="button"
                            className="gb-tag-remove"
                            aria-label={`Retirer ${display(tag)}`}
                            onClick={() => {
                              onChange({ ...form, references: form.references.filter((_, i) => i !== index) })
                              inputRef.current?.focus()
                            }}
                          >
                            <svg viewBox="0 0 12 12" aria-hidden="true">
                              <path d="M3 3l6 6M9 3L3 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                            </svg>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="gb-onestep-recap">
              <ul className="gb-recap" aria-label="Vos réponses">
                {FORM_STEPS.map((item, index) => (
                  <li key={item.id}>
                    <button type="button" className="gb-recap-row" onClick={() => goTo(index)} aria-label={`${item.label} : ${recapValue(item.id, form)}. Modifier`}>
                      <span className="gb-recap-label">{item.label}</span>
                      <span className="gb-recap-value">{recapValue(item.id, form)}</span>
                      <span className="gb-recap-edit" aria-hidden="true">
                        Modifier
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <button ref={createRef} type="button" className="gb-next gb-onestep-create" onClick={create} disabled={launching}>
                {launching ? 'Lancement…' : 'Créer mon app'}
              </button>
              <p className="gb-onestep-msg is-error">{launchError && <span role="alert">{launchError}</span>}</p>
              {nav}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * Points d'avancement : mêmes points que la scène de génération (classes gb-scene-dot*, point courant allongé qui
 * glisse), un par question plus le récapitulatif. Les étapes déjà atteintes sont des boutons ; les suivantes non.
 */
function StepDots({ step, reached, onSelect, reduce }: { step: number; reached: number; onSelect: (step: number) => void; reduce: boolean }) {
  const names = [...FORM_STEPS.map((item, index) => `Étape ${index + 1} : ${item.label}`), 'Vérifier vos réponses']
  return (
    <nav className="gb-scene-dots gb-onestep-dots" aria-label="Étapes du formulaire">
      {names.map((name, index) => {
        const reachable = index <= reached && index !== step
        return (
          <button
            key={name}
            type="button"
            className={['gb-scene-dot', reachable ? 'is-done' : ''].filter(Boolean).join(' ')}
            aria-label={name}
            aria-current={index === step ? 'step' : undefined}
            disabled={!reachable}
            onClick={() => onSelect(index)}
          />
        )
      })}
      <m.span className="gb-scene-dot-current" aria-hidden="true" initial={false} animate={{ x: step * 20 }} transition={tween('base', reduce)} />
    </nav>
  )
}
