import { ArrowCounterClockwiseIcon, PlugsIcon, WifiHighIcon, WifiSlashIcon } from '@phosphor-icons/react'
import type { ConnectionStatus, ReplayControls, ReplaySpeed } from '../../api/events'
import { Badge, type BadgeTone } from '../ui/Badge'
import { Button } from '../ui/Button'
import { cn } from '../ui/cn'

const SPEEDS: Array<{ value: ReplaySpeed; label: string }> = [
  { value: 1, label: 'x1' },
  { value: 2, label: 'x2' },
  { value: 4, label: 'x4' },
  { value: 'instant', label: 'Instantané' },
]

const STATUS: Record<ConnectionStatus, { label: string; tone: BadgeTone }> = {
  connecting: { label: 'connexion…', tone: 'neutral' },
  open: { label: 'en direct', tone: 'ok' },
  reconnecting: { label: 'reconnexion…', tone: 'danger' },
  closed: { label: 'flux fermé', tone: 'neutral' },
}

export interface RunControlsProps {
  status: ConnectionStatus
  ended: boolean
  eventCount: number
  lastSeq: number
  ignored: number
  replay: ReplayControls | null
}

/** État du flux (connexion, reprise) et, en mode Exemples, commandes du lecteur de scénario. */
export function RunControls({ status, ended, eventCount, lastSeq, ignored, replay }: RunControlsProps) {
  const state = ended ? { label: 'génération terminée', tone: 'neutral' as BadgeTone } : STATUS[status]
  const StatusIcon = status === 'reconnecting' ? WifiSlashIcon : WifiHighIcon
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1" role="status">
        <Badge tone={state.tone} icon={<StatusIcon size={12} weight="bold" />}>
          {replay && !ended && status === 'open' ? 'rejeu en cours' : state.label}
        </Badge>
        <span className="text-ink-muted">
          {eventCount} événements reçus · dernier seq <span className="font-mono">{lastSeq}</span>
        </span>
        {status === 'reconnecting' && <span className="text-danger">Reconnexion… les événements déjà reçus sont conservés.</span>}
        {ignored > 0 && <span className="text-ink-faint">{ignored} doublon(s) ignoré(s)</span>}
      </p>
      {replay && (
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Vitesse de rejeu" className="inline-flex rounded-md border border-line bg-sunken p-0.5">
            {SPEEDS.map((speed) => (
              <button
                key={speed.label}
                type="button"
                aria-pressed={replay.speed === speed.value}
                onClick={() => replay.setSpeed(speed.value)}
                className={cn(
                  'rounded-sm px-2.5 py-1 text-sm font-medium transition-colors',
                  replay.speed === speed.value ? 'bg-surface text-ink shadow-card' : 'text-ink-muted hover:text-ink',
                )}
              >
                {speed.label}
              </button>
            ))}
          </div>
          <Button size="sm" icon={<PlugsIcon size={16} />} onClick={replay.simulateDrop} disabled={ended || status !== 'open'}>
            Simuler une coupure
          </Button>
          <Button size="sm" icon={<ArrowCounterClockwiseIcon size={16} />} onClick={replay.restart}>
            Rejouer depuis le début
          </Button>
        </div>
      )}
    </div>
  )
}
