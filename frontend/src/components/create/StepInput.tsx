/**
 * Champ du formulaire de /generate (P10G) : des exemples défilent dans le champ vide ; à la validation, le texte
 * s'efface en fondu avec un léger glissement vers le haut (≈ 200 ms), puis l'étape suivante arrive.
 *
 * Écrit pour ce projet, sans reprendre de code. Défilement des exemples inspiré de « Placeholders And Vanish Input »
 * d'Aceternity UI (https://ui.aceternity.com/components/placeholders-and-vanish-input).
 *
 * - Exemples : l'ancien monte en s'effaçant, le nouveau arrive par le bas (300 ms).
 * - Avec prefers-reduced-motion : simple fondu (exemples et texte validé), sans glissement.
 * - Le parent décide : `onSubmit` renvoie la suite à exécuter après l'effacement, ou null (valeur refusée ou vide).
 * - Animations sur opacity et transform (CSS pour le texte, motion pour les exemples).
 */
import { AnimatePresence, m, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState, type ClipboardEvent, type CSSProperties, type FormEvent, type KeyboardEvent, type RefObject } from 'react'
import { ONE_STEP } from '../../features/create/stage'
import { useDocumentVisible } from './useDocumentVisible'
import { tween } from '../../features/create/motionTokens'

export interface StepInputProps {
  id: string
  value: string
  onValueChange: (value: string) => void
  /** Exemples propres à l'étape ; une nouvelle liste repart du premier. */
  placeholders: readonly string[]
  /** Entrée ou flèche : la suite à exécuter après l'effacement, ou null si la valeur est refusée (ou vide). */
  onSubmit: () => (() => void) | null
  /** Nom accessible de la flèche. */
  submitLabel: string
  type?: 'text' | 'url'
  inputMode?: 'url'
  autoComplete?: string
  /** Id du titre de l'étape, qui nomme le champ. */
  labelledBy?: string
  invalid?: boolean
  describedBy?: string
  /** Référence du champ (le parent y donne le focus). */
  inputRef?: RefObject<HTMLInputElement | null>
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void
  onPaste?: (event: ClipboardEvent<HTMLInputElement>) => void
}

export function StepInput({
  id,
  value,
  onValueChange,
  placeholders,
  onSubmit,
  submitLabel,
  type = 'text',
  inputMode,
  autoComplete = 'off',
  labelledBy,
  invalid,
  describedBy,
  inputRef,
  onKeyDown,
  onPaste,
}: StepInputProps) {
  const reduce = Boolean(useReducedMotion())
  const visible = useDocumentVisible()
  const localInput = useRef<HTMLInputElement | null>(null)
  const ownInput = inputRef ?? localInput
  const [leaving, setLeaving] = useState(false)
  const [index, setIndex] = useState(0)
  const [shownFor, setShownFor] = useState(placeholders)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // nouvelle étape : les exemples repartent du premier
  if (shownFor !== placeholders) {
    setShownFor(placeholders)
    setIndex(0)
  }

  const cycling = visible && !value && !leaving && placeholders.length > 1
  useEffect(() => {
    if (!cycling) return
    const interval = setInterval(() => setIndex((current) => (current + 1) % placeholders.length), ONE_STEP.placeholderMs)
    return () => clearInterval(interval)
  }, [cycling, placeholders])

  // démontage pendant l'effacement : on s'arrête sans exécuter la suite
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const submit = (event?: FormEvent) => {
    event?.preventDefault()
    if (leaving) return
    const next = onSubmit()
    if (!next) return
    if (!value.trim() || ONE_STEP.leaveMs <= 0) {
      next()
      return
    }
    setLeaving(true)
    timer.current = setTimeout(() => {
      timer.current = null
      setLeaving(false)
      next()
    }, ONE_STEP.leaveMs)
  }

  const placeholder = placeholders[index] ?? ''

  return (
    <form
      className={['gb-step-field', leaving ? 'is-leaving' : '', reduce ? 'is-reduced' : '', invalid ? 'is-invalid' : ''].filter(Boolean).join(' ')}
      noValidate
      onSubmit={submit}
      data-testid="step-field"
      data-leaving={leaving ? 'true' : undefined}
    >
      <input
        ref={ownInput}
        id={id}
        className="gb-step-input"
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        spellCheck={type === 'url' ? false : undefined}
        value={value}
        readOnly={leaving}
        aria-labelledby={labelledBy}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        style={{ '--leave-ms': `${ONE_STEP.leaveMs}ms` } as CSSProperties}
        onChange={(event) => onValueChange(event.target.value)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
      />
      {!value && !leaving && (
        <span className="gb-step-placeholder" aria-hidden="true">
          <AnimatePresence initial={false}>
            <m.span
              key={placeholder}
              className="gb-step-placeholder-text"
              data-testid="step-placeholder"
              initial={{ opacity: 0, y: reduce ? 0 : 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduce ? 0 : -18 }}
              transition={tween('base', reduce)}
            >
              {placeholder}
            </m.span>
          </AnimatePresence>
        </span>
      )}
      <button type="submit" className="gb-step-submit" aria-label={submitLabel} disabled={leaving}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </form>
  )
}
