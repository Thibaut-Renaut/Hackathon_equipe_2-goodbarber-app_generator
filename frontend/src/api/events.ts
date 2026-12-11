/**
 * Flux des `workflow-event` d'un run : `useRunEvents(runId)`.
 *
 * - Mode API : SSE sur `GET /api/runs/{id}/events` (route P04). Trames `id: <seq>` + `data: <JSON>`.
 *   Reconnexion automatique avec délai croissant borné ; chaque reconnexion recrée l'EventSource avec
 *   `?last_seq=N` (le navigateur n'envoie Last-Event-ID que pour ses propres reconnexions).
 *   Contrat attendu du backend : frontend/docs/EVENTS_CONTRACT.md.
 * - Mode Exemples : un lecteur rejoue le scénario de src/fixtures/scenarios (x1, x4, instantané) et peut
 *   simuler une coupure (reprise depuis le dernier seq, doublons renvoyés puis ignorés).
 *
 * Ordre : les événements reçus sont regroupés par lots courts, triés par `seq`, puis ajoutés en fin de
 * liste seulement s'ils sont plus récents que le dernier seq affiché. Un doublon (seq déjà vu) est ignoré ;
 * l'affichage n'est jamais réordonné après coup.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useDataSource, type DataSource } from '../data/DataSourceContext'
import { deriveRunState, type DerivedRunState } from '../features/run/derive'
import { DEMO_RUN_SCENARIO } from '../fixtures/scenarios/demoRun'
import type { WorkflowEvent } from '../types/generated'
import { endpoints } from './endpoints'

export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting' | 'closed'

export interface RunEventsSnapshot {
  events: WorkflowEvent[]
  lastSeq: number
  status: ConnectionStatus
  /** Vrai après `run_completed` ou `run_failed` : le flux est terminé. */
  ended: boolean
  /** Erreur définitive (tentatives de reconnexion épuisées), sinon null. */
  error: string | null
  /** Événements ignorés : doublons, seq déjà dépassé, trames illisibles ou d'un autre run. */
  ignored: number
}

export const TERMINAL_EVENT_TYPES: ReadonlySet<WorkflowEvent['type']> = new Set(['run_completed', 'run_failed'])

const EMPTY_SNAPSHOT: RunEventsSnapshot = { events: [], lastSeq: 0, status: 'closed', ended: false, error: null, ignored: 0 }

/**
 * Ajoute `incoming` à `current` (déjà trié) : tri par seq, doublons et seq ≤ dernier seq ignorés.
 * Renvoie le même tableau si rien n'est ajouté (aucun re-rendu inutile).
 */
export function mergeEvents(current: readonly WorkflowEvent[], incoming: readonly WorkflowEvent[]): WorkflowEvent[] {
  let lastSeq = current.length > 0 ? current[current.length - 1].seq : 0
  const added: WorkflowEvent[] = []
  for (const event of [...incoming].sort((a, b) => a.seq - b.seq)) {
    if (event.seq <= lastSeq) continue
    added.push(event)
    lastSeq = event.seq
  }
  return added.length === 0 ? (current as WorkflowEvent[]) : [...current, ...added]
}

/** Vérification minimale d'une trame reçue (le backend valide déjà contre le schéma). */
export function parseEventFrame(raw: string, runId: string): WorkflowEvent | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (!value || typeof value !== 'object') return null
  const event = value as Partial<WorkflowEvent>
  const valid =
    event.run_id === runId &&
    typeof event.seq === 'number' &&
    Number.isInteger(event.seq) &&
    event.seq >= 1 &&
    typeof event.ts === 'string' &&
    typeof event.type === 'string' &&
    typeof event.node === 'string' &&
    typeof event.message === 'string'
  return valid ? (event as WorkflowEvent) : null
}

/** Base commune : journal ordonné, lots courts, abonnement compatible useSyncExternalStore. */
abstract class RunEventStream {
  protected snapshot: RunEventsSnapshot
  private readonly listeners = new Set<() => void>()
  private pending: WorkflowEvent[] = []
  private flushTimer: ReturnType<typeof setTimeout> | null = null
  private endNotified = false
  private readonly flushDelayMs: number

  protected constructor(flushDelayMs: number) {
    this.flushDelayMs = flushDelayMs
    this.snapshot = { ...EMPTY_SNAPSHOT, status: 'connecting' }
  }

  abstract start(): void
  abstract stop(): void

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getSnapshot = () => this.snapshot

  protected update(patch: Partial<RunEventsSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch }
    for (const listener of this.listeners) listener()
  }

  /** Met des événements en attente ; ils seront triés et ajoutés au prochain lot. */
  protected enqueue(events: readonly WorkflowEvent[], immediate = false) {
    this.pending.push(...events)
    if (immediate || this.flushDelayMs <= 0) this.flush()
    else this.flushTimer ??= setTimeout(() => this.flush(), this.flushDelayMs)
  }

  protected countIgnored(count: number) {
    this.update({ ignored: this.snapshot.ignored + count })
  }

  flush() {
    if (this.flushTimer) clearTimeout(this.flushTimer)
    this.flushTimer = null
    if (this.pending.length === 0) return
    const incoming = this.pending
    this.pending = []
    const events = mergeEvents(this.snapshot.events, incoming)
    const addedCount = events.length - this.snapshot.events.length
    const added = events.slice(this.snapshot.events.length)
    const ended = this.snapshot.ended || added.some((event) => TERMINAL_EVENT_TYPES.has(event.type))
    this.update({
      events,
      lastSeq: events.length > 0 ? events[events.length - 1].seq : 0,
      ended,
      status: ended ? 'closed' : this.snapshot.status,
      ignored: this.snapshot.ignored + incoming.length - addedCount,
    })
    if (ended && !this.endNotified) {
      this.endNotified = true
      this.onEnded()
    }
  }

  protected onEnded() {}

}

/** Interface minimale d'EventSource utilisée (remplaçable en test). */
export interface EventSourceLike {
  onopen: ((event: Event) => void) | null
  onmessage: ((event: MessageEvent<string>) => void) | null
  onerror: ((event: Event) => void) | null
  close(): void
}

export interface SseOptions {
  createEventSource?: (url: string) => EventSourceLike
  /** Premier délai de reconnexion ; doublé à chaque échec, plafonné à maxDelayMs. */
  baseDelayMs?: number
  maxDelayMs?: number
  /** Tentatives successives sans succès avant d'abandonner (état `closed` + erreur). */
  maxAttempts?: number
  flushDelayMs?: number
}

export const SSE_DEFAULTS = { baseDelayMs: 1000, maxDelayMs: 15_000, maxAttempts: 10, flushDelayMs: 50 } as const

/** Délai avant la tentative n (1, 2, 3…) : base × 2^(n−1), plafonné. */
export function reconnectDelay(attempt: number, baseDelayMs: number, maxDelayMs: number): number {
  return Math.min(baseDelayMs * 2 ** Math.max(0, attempt - 1), maxDelayMs)
}

export class SseRunEventStream extends RunEventStream {
  private source: EventSourceLike | null = null
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private attempts = 0
  private stopped = true
  private readonly options: Required<Omit<SseOptions, 'createEventSource'>> & Pick<SseOptions, 'createEventSource'>

  private readonly runId: string

  constructor(runId: string, options: SseOptions = {}) {
    const merged = { ...SSE_DEFAULTS, ...options }
    super(merged.flushDelayMs)
    this.runId = runId
    this.options = merged
  }

  start() {
    if (!this.stopped || this.snapshot.ended) return
    this.stopped = false
    this.connect()
  }

  stop() {
    this.stopped = true
    this.flush()
    this.closeSource()
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryTimer = null
  }

  private connect() {
    this.retryTimer = null
    if (this.stopped || this.snapshot.ended) return
    this.flush() // le dernier seq doit être à jour avant de demander la suite
    if (this.attempts === 0) this.update({ status: 'connecting' })
    const create = this.options.createEventSource ?? ((url: string) => new EventSource(url) as EventSourceLike)
    const source = create(endpoints.runEvents(this.runId, this.snapshot.lastSeq))
    this.source = source
    source.onopen = () => {
      this.attempts = 0
      this.update({ status: 'open', error: null })
    }
    source.onmessage = (message) => {
      const event = parseEventFrame(message.data, this.runId)
      if (!event) {
        this.countIgnored(1)
        return
      }
      this.enqueue([event], TERMINAL_EVENT_TYPES.has(event.type))
    }
    source.onerror = () => {
      if (source !== this.source) return
      this.flush()
      this.closeSource()
      if (this.stopped || this.snapshot.ended) return
      this.scheduleReconnect()
    }
  }

  private scheduleReconnect() {
    this.attempts += 1
    if (this.attempts > this.options.maxAttempts) {
      this.update({ status: 'closed', error: `Flux interrompu : ${this.options.maxAttempts} tentatives de reconnexion sans succès.` })
      return
    }
    this.update({ status: 'reconnecting' })
    this.retryTimer = setTimeout(() => this.connect(), reconnectDelay(this.attempts, this.options.baseDelayMs, this.options.maxDelayMs))
  }

  private closeSource() {
    if (!this.source) return
    this.source.onopen = null
    this.source.onmessage = null
    this.source.onerror = null
    this.source.close()
    this.source = null
  }

  protected override onEnded() {
    this.closeSource()
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryTimer = null
  }
}

export type ReplaySpeed = 1 | 2 | 4 | 'instant'

/** Rythme du lecteur : écart réel entre deux événements, borné, divisé par la vitesse. */
export const REPLAY_PACING = { minGapMs: 150, maxGapMs: 2500, dropDurationMs: 1500, duplicatesOnResume: 2 } as const

export function replayDelay(previous: WorkflowEvent | undefined, next: WorkflowEvent, speed: 1 | 2 | 4): number {
  const gap = previous ? new Date(next.ts).getTime() - new Date(previous.ts).getTime() : 0
  const bounded = Math.min(Math.max(Number.isFinite(gap) ? gap : 0, REPLAY_PACING.minGapMs), REPLAY_PACING.maxGapMs)
  return bounded / speed
}

/**
 * Lecteur du scénario d'exemple. Il se comporte comme le serveur SSE : après une coupure simulée,
 * il reprend depuis le dernier seq reçu et renvoie volontairement les derniers événements déjà
 * livrés (doublons), que le journal ignore.
 */
export class ScenarioRunEventStream extends RunEventStream {
  private readonly scenario: WorkflowEvent[]
  private index = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private stopped = true
  private dropping = false
  /** Pause sur `review_required` (parcours client) : le lecteur attend `release()`, comme le graphe attend la validation. */
  private readonly pauseAtReview: boolean
  private held = false
  private readonly released = new Set<number>()
  speed: ReplaySpeed

  constructor(scenario: readonly WorkflowEvent[], options: { speed?: ReplaySpeed; pauseAtReview?: boolean } = {}) {
    super(0)
    this.scenario = [...scenario].sort((a, b) => a.seq - b.seq)
    this.speed = options.speed ?? 1
    this.pauseAtReview = options.pauseAtReview ?? false
  }

  /** Reprend la lecture après une pause sur `review_required` (sans effet si le lecteur n'est pas en pause). */
  release() {
    if (!this.held) return
    this.held = false
    const previous = this.scenario[this.index - 1]
    if (previous) this.released.add(previous.seq)
    if (!this.stopped && !this.dropping) this.scheduleNext()
  }

  /** Vrai si l'événement doit mettre le lecteur en pause une fois livré. */
  private holdsAfter(event: WorkflowEvent): boolean {
    return this.pauseAtReview && event.type === 'review_required' && !this.released.has(event.seq)
  }

  start() {
    if (!this.stopped || this.snapshot.ended) return
    this.stopped = false
    this.resumeFromLastSeq()
    this.update({ status: 'open' })
    this.scheduleNext()
  }

  stop() {
    this.stopped = true
    this.dropping = false
    this.clearTimer()
  }

  setSpeed(speed: ReplaySpeed) {
    this.speed = speed
    if (!this.stopped && !this.dropping) {
      this.clearTimer()
      this.scheduleNext()
    }
  }

  /** Coupure simulée : état « reconnexion », puis reprise depuis le dernier seq avec doublons renvoyés. */
  simulateDrop() {
    if (this.stopped || this.dropping || this.snapshot.ended) return
    this.dropping = true
    this.clearTimer()
    this.update({ status: 'reconnecting' })
    const pause = this.speed === 'instant' ? 0 : REPLAY_PACING.dropDurationMs / this.speed
    this.timer = setTimeout(() => {
      this.timer = null
      this.dropping = false
      const lastSeq = this.snapshot.lastSeq
      const alreadySent = this.scenario.filter((event) => event.seq <= lastSeq)
      this.resumeFromLastSeq()
      this.update({ status: 'open' })
      this.enqueue(alreadySent.slice(-REPLAY_PACING.duplicatesOnResume))
      this.scheduleNext()
    }, pause)
  }

  private resumeFromLastSeq() {
    const lastSeq = this.snapshot.lastSeq
    const next = this.scenario.findIndex((event) => event.seq > lastSeq)
    this.index = next === -1 ? this.scenario.length : next
  }

  private scheduleNext() {
    if (this.stopped || this.held || this.index >= this.scenario.length || this.snapshot.ended) return
    if (this.speed === 'instant') {
      const rest = this.scenario.slice(this.index)
      const hold = rest.findIndex((event) => this.holdsAfter(event))
      const batch = hold === -1 ? rest : rest.slice(0, hold + 1)
      this.index += batch.length
      this.enqueue(batch)
      if (hold !== -1) this.held = true
      return
    }
    const next = this.scenario[this.index]
    const delay = replayDelay(this.scenario[this.index - 1], next, this.speed)
    this.timer = setTimeout(() => {
      this.timer = null
      this.index += 1
      this.enqueue([next])
      if (this.holdsAfter(next)) this.held = true
      else this.scheduleNext()
    }, delay)
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }
}

class IdleStream extends RunEventStream {
  constructor() {
    super(0)
    this.snapshot = EMPTY_SNAPSHOT
  }
  start() {}
  stop() {}
}

export interface ReplayControls {
  speed: ReplaySpeed
  setSpeed: (speed: ReplaySpeed) => void
  /** Relance le scénario depuis le début. */
  restart: () => void
  simulateDrop: () => void
  /** Reprend un rejeu mis en pause sur `review_required` (option `pauseAtReview`). */
  release: () => void
}

export interface UseRunEventsResult extends RunEventsSnapshot {
  derived: DerivedRunState
  source: DataSource
  /** Mode API sans run sélectionné. */
  missingContext: 'run' | null
  /** Contrôles du lecteur (mode Exemples seulement). */
  replay: ReplayControls | null
}

export interface UseRunEventsOptions {
  /** Scénario rejoué en mode Exemples (par défaut : src/fixtures/scenarios/demoRun). */
  scenario?: readonly WorkflowEvent[]
  sse?: SseOptions
  /** Vitesse de départ du lecteur (mode Exemples). */
  initialSpeed?: ReplaySpeed
  /** Mode Exemples : le lecteur s'arrête sur `review_required` jusqu'à `replay.release()` (parcours client). */
  pauseAtReview?: boolean
}

/** Lit la vitesse de rejeu d'un paramètre d'URL (`?replay=instant|x4|x1`) ; undefined si absent ou invalide. */
export function parseReplaySpeed(value: string | null): ReplaySpeed | undefined {
  if (value === 'instant') return 'instant'
  if (value === 'x4') return 4
  if (value === 'x2') return 2
  if (value === 'x1') return 1
  return undefined
}

/** Événements d'un run en direct (API) ou rejoués (Exemples), avec l'état dérivé. */
export function useRunEvents(runId: string | null, options: UseRunEventsOptions = {}): UseRunEventsResult {
  const { source } = useDataSource()
  const scenario = options.scenario ?? DEMO_RUN_SCENARIO
  const sse = options.sse
  const pauseAtReview = options.pauseAtReview ?? false
  const [speed, setSpeed] = useState<ReplaySpeed>(options.initialSpeed ?? 1)
  const [restartKey, setRestartKey] = useState(0)

  const stream = useMemo<RunEventStream>(() => {
    void restartKey
    if (!runId) return new IdleStream()
    return source === 'fixtures' ? new ScenarioRunEventStream(scenario, { pauseAtReview }) : new SseRunEventStream(runId, sse)
  }, [source, runId, scenario, sse, restartKey, pauseAtReview])

  // la vitesse est appliquée avant le démarrage (effets exécutés dans l'ordre de déclaration)
  useEffect(() => {
    if (stream instanceof ScenarioRunEventStream) stream.setSpeed(speed)
  }, [stream, speed])

  useEffect(() => {
    stream.start()
    return () => stream.stop()
  }, [stream])

  const snapshot = useSyncExternalStore(stream.subscribe, stream.getSnapshot)
  const derived = useMemo(() => deriveRunState(snapshot.events), [snapshot.events])

  const replay = useMemo<ReplayControls | null>(
    () =>
      stream instanceof ScenarioRunEventStream
        ? {
            speed,
            setSpeed,
            restart: () => setRestartKey((key) => key + 1),
            simulateDrop: () => stream.simulateDrop(),
            release: () => stream.release(),
          }
        : null,
    [stream, speed],
  )

  return {
    ...snapshot,
    derived,
    source,
    missingContext: source === 'api' && !runId ? 'run' : null,
    replay,
  }
}
