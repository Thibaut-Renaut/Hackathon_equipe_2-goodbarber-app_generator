import { useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'

export interface TagInputProps {
  id: string
  /** Liens déjà ajoutés (pastilles). */
  tags: string[]
  /** Texte en cours de saisie (contrôlé par la page : il compte dans la validation). */
  draft: string
  onDraftChange: (value: string) => void
  /** Ajoute le texte saisi (une ou plusieurs adresses) ; la page décide de ce qui est accepté. */
  onCommit: (text: string) => void
  onRemove: (index: number) => void
  /** Index des pastilles en erreur (ex. doublon du site web saisi après coup). */
  invalidIndexes?: ReadonlySet<number>
  disabled?: boolean
  placeholder?: string
  describedBy?: string
  invalid?: boolean
}

/** Nombre de lignes de pastilles visibles avant « +N » (la zone ne grandit pas au-delà). */
const MAX_ROWS = 2
const SEPARATORS = /[\s,;]+/

const display = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '')

/**
 * Champ à étiquettes de « Other references » : on colle ou tape une adresse, Entrée ou virgule l'ajoute comme
 * pastille supprimable ; Retour arrière dans le champ vide retire la dernière. Les pastilles passent à la ligne
 * sur deux lignes au plus, puis un bouton « +N » permet de les voir toutes (zone défilante, même hauteur).
 */
export function TagInput({ id, tags, draft, onDraftChange, onCommit, onRemove, invalidIndexes, disabled, placeholder, describedBy, invalid }: TagInputProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [visible, setVisible] = useState<number>(tags.length)
  const [measuredFor, setMeasuredFor] = useState(tags.length)
  const [expanded, setExpanded] = useState(false)

  // Après chaque changement de la liste : toutes les pastilles, puis on en retire tant que le champ passe
  // au-delà de la deuxième ligne (mesure dans le navigateur ; jsdom n'a pas de mise en page : tout reste visible).
  if (measuredFor !== tags.length) {
    setMeasuredFor(tags.length)
    setVisible(tags.length)
  }
  useLayoutEffect(() => {
    if (expanded) return
    const box = boxRef.current
    const input = inputRef.current
    const first = box?.querySelector<HTMLElement>('.gb-tag')
    if (!box || !input || !first) return
    const rowHeight = first.offsetHeight
    if (rowHeight === 0) return
    const rows = Math.round((input.offsetTop - first.offsetTop) / rowHeight) + 1
    if (rows > MAX_ROWS && visible > 0) setVisible((value) => value - 1)
  }, [visible, expanded, tags.length])

  const hidden = expanded ? 0 : Math.max(0, tags.length - visible)
  const shown = expanded ? tags : tags.slice(0, visible)

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if ((event.key === 'Enter' || event.key === ',') && draft.trim()) {
      event.preventDefault()
      onCommit(draft)
    } else if (event.key === ',') {
      event.preventDefault()
    } else if (event.key === 'Backspace' && !draft && tags.length > 0) {
      event.preventDefault()
      onRemove(tags.length - 1)
    }
  }

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData('text')
    if (!SEPARATORS.test(text.trim())) return
    event.preventDefault()
    onCommit(`${draft} ${text}`)
  }

  return (
    <div
      ref={boxRef}
      className={['gb-tags', expanded ? 'is-expanded' : '', invalid ? 'is-invalid' : ''].filter(Boolean).join(' ')}
      onClick={(event) => {
        if (event.target === event.currentTarget) inputRef.current?.focus()
      }}
      onBlur={(event) => {
        // la liste complète se replie quand le focus quitte le champ (pas en passant d'une pastille à l'autre)
        if (expanded && !event.currentTarget.contains(event.relatedTarget as Node | null)) setExpanded(false)
      }}
    >
      {tags.length > 0 && (
        <ul className="gb-tag-list" aria-label="References added">
          {shown.map((tag, index) => (
            <li key={tag} className={['gb-tag', invalidIndexes?.has(index) ? 'is-invalid' : ''].filter(Boolean).join(' ')} title={tag}>
              <span className="gb-tag-text">{display(tag)}</span>
              {invalidIndexes?.has(index) && <span className="sr-only"> (error)</span>}
              <button
                type="button"
                className="gb-tag-remove"
                aria-label={`Remove ${display(tag)}`}
                onClick={() => {
                  onRemove(index)
                  inputRef.current?.focus()
                }}
              >
                <svg viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M3 3l6 6M9 3L3 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
            </li>
          ))}
          {hidden > 0 && (
            <li className="gb-tag-more-item">
              <button type="button" className="gb-tag-more" aria-expanded={false} aria-label={`Show ${hidden} more references`} onClick={() => setExpanded(true)}>
                +{hidden}
              </button>
            </li>
          )}
        </ul>
      )}
      <input
        ref={inputRef}
        id={id}
        className="gb-tag-input"
        type="text"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        value={draft}
        disabled={disabled}
        placeholder={tags.length === 0 ? placeholder : 'Add another link'}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        onChange={(event) => onDraftChange(event.target.value)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onBlur={() => {
          if (draft.trim()) onCommit(draft)
        }}
      />
    </div>
  )
}
