import { useId, useState, type FormEvent } from 'react'
import { requestReadyEmail } from '../../api/runs'
import { isValidEmail } from '../../features/create/capabilities'

type State = 'idle' | 'sending' | 'sent' | 'error'

/**
 * « Prévenez-moi » (P10I) : toujours affiché en mode Exemples (simulé) ; en mode API seulement si
 * `CLIENT_CAPABILITIES.emailWhenReady` est vrai (ou en développement avec `?capabilities=email`, simulé).
 * SIMULATION : avec `simulated`, AUCUN appel réseau n'est fait et l'adresse n'est gardée nulle part (ni
 * localStorage ni autre stockage : seulement l'état du champ) ; la confirmation s'affiche après un court délai.
 */
export function NotifyEmail({ runId, simulated }: { runId: string | null; simulated: boolean }) {
  const id = useId()
  const [email, setEmail] = useState('')
  const [state, setState] = useState<State>('idle')
  const [invalid, setInvalid] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!isValidEmail(email)) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    setState('sending')
    try {
      if (simulated) await new Promise((resolve) => setTimeout(resolve, 300)) // simulation : rien n'est envoyé
      else if (runId) await requestReadyEmail(runId, email.trim())
      else throw new Error('run_id absent')
      setState('sent')
      setEmail('') // l'adresse n'est pas gardée après l'envoi
    } catch {
      setState('error')
    }
  }

  if (state === 'sent') {
    return (
      <p className="gb-notify gb-notify-sent" role="status" data-testid="notify-email">
        C’est noté, nous vous écrirons dès qu’elle sera prête.
      </p>
    )
  }

  return (
    <form className="gb-notify" onSubmit={(event) => void submit(event)} noValidate data-testid="notify-email">
      <label className="gb-notify-label" htmlFor={`${id}-email`}>
        Laissez votre e-mail, nous vous préviendrons quand votre app sera prête.
      </label>
      <div className="gb-notify-row">
        <input
          id={`${id}-email`}
          className="gb-notify-input"
          type="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value)
            setInvalid(false)
          }}
          aria-invalid={invalid || undefined}
          aria-describedby={`${id}-hint${invalid || state === 'error' ? ` ${id}-error` : ''}`}
          disabled={state === 'sending'}
        />
        <button type="submit" className="gb-secondary gb-notify-button" disabled={state === 'sending'}>
          {state === 'sending' ? 'Envoi…' : 'Me prévenir'}
        </button>
      </div>
      {(invalid || state === 'error') && (
        <p id={`${id}-error`} className="gb-notify-error" role="alert">
          {invalid ? 'Saisissez une adresse e-mail valide.' : 'Votre adresse n’a pas pu être enregistrée. Réessayez.'}
        </p>
      )}
      <p id={`${id}-hint`} className="gb-notify-hint">
        Utilisé uniquement pour cet envoi.
      </p>
    </form>
  )
}
