/**
 * Champ du formulaire de /generate (P10G) : des exemples défilent dans le champ vide ; à la validation, le texte
 * se dissout en particules (canvas), puis l'étape suivante arrive.
 *
 * Écrit pour ce projet, sans reprendre de code. Inspiré de « Placeholders And Vanish Input » d'Aceternity UI
 * (https://ui.aceternity.com/components/placeholders-and-vanish-input), lui-même inspiré du champ de la page
 * d'accueil d'OpenAI et de l'article de Rauno Freiberg sur l'effet « vanish ».
 *
 * - Le canvas (aria-hidden) n'existe et ne tourne que pendant la dissolution ; sans contexte 2D, simple attente.
 * - Avec prefers-reduced-motion : ni dissolution ni défilement des exemples (le premier reste affiché).
 * - Le parent décide : `onSubmit` renvoie la suite à exécuter après la dissolution, ou null (rien ne se dissout).
 */
import { AnimatePresence, m, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent, type RefObject } from 'react'
import { ONE_STEP } from '../../features/create/stage'
import { useDocumentVisible } from './useDocumentVisible'

export interface VanishInputProps {
  id: string
  value: string
  onValueChange: (value: string) => void
  /** Exemples propres à l'étape ; une nouvelle liste repart du premier. */
  placeholders: readonly string[]
  /** Entrée ou flèche : la suite à exécuter après la dissolution, ou null si la valeur est refusée (ou vide). */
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

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  delay: number
  color: string
}

/** Échantillonne le texte dessiné : un point tous les `step` pixels (au plus ~3 000 particules). */
function sampleText(ctx: CanvasRenderingContext2D, width: number, height: number): Particle[] {
  const { data } = ctx.getImageData(0, 0, width, height)
  let minX = width
  let maxX = 0
  const points: { x: number; y: number; color: string }[] = []
  const step = Math.max(2, Math.round(Math.sqrt((width * height) / 60_000)))
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4
      if (data[i + 3] < 100) continue
      points.push({ x, y, color: `rgba(${data[i]}, ${data[i + 1]}, ${data[i + 2]}, ` })
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
    }
  }
  const span = Math.max(1, maxX - minX)
  // la dissolution balaie le texte de la fin vers le début, chaque point s'envole un peu vers la droite et le haut
  return points.map((point) => ({
    ...point,
    delay: ((maxX - point.x) / span) * 0.45,
    vx: 0.6 + Math.random() * 1.8,
    vy: (Math.random() - 0.65) * 1.6,
  }))
}

/** Lance la dissolution ; renvoie la fonction d'arrêt. `done` est appelé une fois, à la fin ou à l'arrêt. */
function runVanish(canvas: HTMLCanvasElement, input: HTMLInputElement, text: string, durationMs: number, done: () => void): () => void {
  let finished = false
  let frame = 0
  const finish = () => {
    if (finished) return
    finished = true
    cancelAnimationFrame(frame)
    clearTimeout(fallback)
    done()
  }
  const fallback = setTimeout(finish, durationMs + 100)

  const rect = input.getBoundingClientRect()
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const width = Math.max(1, Math.round(rect.width * dpr))
  const height = Math.max(1, Math.round(rect.height * dpr))
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx || rect.width === 0) {
    finish()
    return finish
  }

  const style = getComputedStyle(input)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  ctx.fillStyle = style.color
  ctx.textBaseline = 'middle'
  ctx.fillText(text, parseFloat(style.paddingLeft) - input.scrollLeft, rect.height / 2)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  const particles = sampleText(ctx, width, height)
  const size = Math.max(1, Math.round(dpr * 1.2))
  const start = performance.now()

  const draw = (now: number) => {
    const t = Math.min(1, (now - start) / durationMs)
    ctx.clearRect(0, 0, width, height)
    for (const p of particles) {
      const local = Math.max(0, (t - p.delay) / (1 - p.delay))
      const alpha = 1 - local
      if (alpha <= 0) continue
      const travel = local * 40 * dpr
      ctx.fillStyle = `${p.color}${alpha.toFixed(2)})`
      ctx.fillRect(p.x + p.vx * travel, p.y + p.vy * travel, size, size)
    }
    if (t < 1) frame = requestAnimationFrame(draw)
    else finish()
  }
  frame = requestAnimationFrame(draw)
  return finish
}

export function VanishInput({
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
}: VanishInputProps) {
  const reduce = Boolean(useReducedMotion())
  const visible = useDocumentVisible()
  const localInput = useRef<HTMLInputElement | null>(null)
  const ownInput = inputRef ?? localInput
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stopRef = useRef<(() => void) | null>(null)
  const [vanishing, setVanishing] = useState<string | null>(null)
  const [index, setIndex] = useState(0)
  const [shownFor, setShownFor] = useState(placeholders)

  // nouvelle étape : les exemples repartent du premier
  if (shownFor !== placeholders) {
    setShownFor(placeholders)
    setIndex(0)
  }

  const cycling = !reduce && visible && !value && vanishing === null && placeholders.length > 1
  useEffect(() => {
    if (!cycling) return
    const timer = setInterval(() => setIndex((current) => (current + 1) % placeholders.length), ONE_STEP.placeholderMs)
    return () => clearInterval(timer)
  }, [cycling, placeholders])

  // pendant la dissolution, le canvas est monté : on la lance, puis on exécute la suite
  const pending = useRef<(() => void) | null>(null)
  useEffect(() => {
    if (vanishing === null) return
    const canvas = canvasRef.current
    const input = ownInput.current
    const then = () => {
      stopRef.current = null
      setVanishing(null)
      const next = pending.current
      pending.current = null
      next?.()
    }
    if (!canvas || !input) {
      then()
      return
    }
    stopRef.current = runVanish(canvas, input, vanishing, ONE_STEP.vanishMs, then)
  }, [vanishing, ownInput])
  useEffect(
    () => () => {
      // démontage pendant la dissolution : on l'arrête sans exécuter la suite
      pending.current = null
      stopRef.current?.()
    },
    [],
  )

  const submit = (event?: FormEvent) => {
    event?.preventDefault()
    if (vanishing !== null) return
    const next = onSubmit()
    if (!next) return
    if (reduce || !value.trim() || ONE_STEP.vanishMs <= 0) {
      next()
      return
    }
    pending.current = next
    setVanishing(value)
  }

  const placeholder = placeholders[index] ?? ''

  return (
    <form className={['gb-vanish', vanishing !== null ? 'is-vanishing' : '', invalid ? 'is-invalid' : ''].filter(Boolean).join(' ')} noValidate onSubmit={submit} data-testid="vanish-field" data-vanishing={vanishing !== null ? 'true' : undefined}>
      {vanishing !== null && <canvas ref={canvasRef} className="gb-vanish-canvas" aria-hidden="true" data-testid="vanish-canvas" />}
      <input
        ref={ownInput}
        id={id}
        className="gb-vanish-input"
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        spellCheck={type === 'url' ? false : undefined}
        value={vanishing ?? value}
        readOnly={vanishing !== null}
        aria-labelledby={labelledBy}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        onChange={(event) => onValueChange(event.target.value)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
      />
      {!value && vanishing === null && (
        <span className="gb-vanish-placeholder" aria-hidden="true">
          <AnimatePresence mode="wait" initial={false}>
            <m.span
              key={placeholder}
              className="gb-vanish-placeholder-text"
              data-testid="vanish-placeholder"
              initial={{ opacity: 0, y: reduce ? 0 : 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduce ? 0 : -10 }}
              transition={{ duration: 0.3, ease: 'easeOut' }}
            >
              {placeholder}
            </m.span>
          </AnimatePresence>
        </span>
      )}
      <button type="submit" className="gb-vanish-submit" aria-label={submitLabel} disabled={vanishing !== null}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </form>
  )
}
