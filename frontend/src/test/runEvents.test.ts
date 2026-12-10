import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  mergeEvents,
  parseEventFrame,
  reconnectDelay,
  replayDelay,
  ScenarioRunEventStream,
  SseRunEventStream,
  type EventSourceLike,
} from '../api/events'
import { DEMO_RUN_SCENARIO } from '../fixtures/scenarios/demoRun'
import type { WorkflowEvent } from '../types/generated'

const RUN = 'run_t1'

function ev(seq: number, type: WorkflowEvent['type'] = 'node_started', extra: Partial<WorkflowEvent> = {}): WorkflowEvent {
  return {
    schema_version: '2.0.0',
    run_id: RUN,
    seq,
    ts: new Date(Date.UTC(2026, 11, 10, 9, 0, seq)).toISOString(),
    type,
    node: 'crawl',
    message: `événement ${seq}`,
    ...extra,
  }
}

/** EventSource simulé : chaque instance garde son URL ; le test pilote open / message / error. */
class FakeEventSource implements EventSourceLike {
  static instances: FakeEventSource[] = []
  onopen: ((event: Event) => void) | null = null
  onmessage: ((event: MessageEvent<string>) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  closed = false
  readonly url: string
  constructor(url: string) {
    this.url = url
    FakeEventSource.instances.push(this)
  }
  close() {
    this.closed = true
  }
  open() {
    this.onopen?.(new Event('open'))
  }
  send(event: WorkflowEvent | string) {
    const data = typeof event === 'string' ? event : JSON.stringify(event)
    this.onmessage?.(new MessageEvent('message', { data }))
  }
  fail() {
    this.onerror?.(new Event('error'))
  }
  static last() {
    return FakeEventSource.instances[FakeEventSource.instances.length - 1]
  }
}

function sseStream(options: Partial<ConstructorParameters<typeof SseRunEventStream>[1]> = {}) {
  return new SseRunEventStream(RUN, {
    createEventSource: (url) => new FakeEventSource(url),
    flushDelayMs: 50,
    baseDelayMs: 1000,
    maxDelayMs: 8000,
    maxAttempts: 4,
    ...options,
  })
}

const seqs = (events: readonly WorkflowEvent[]) => events.map((event) => event.seq)

beforeEach(() => {
  FakeEventSource.instances = []
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('mergeEvents', () => {
  it('trie par seq, ignore doublons et seq déjà dépassés, ne réordonne jamais l’existant', () => {
    const first = mergeEvents([], [ev(3), ev(1), ev(2), ev(2)])
    expect(seqs(first)).toEqual([1, 2, 3])
    const second = mergeEvents(first, [ev(5), ev(2), ev(4)])
    expect(seqs(second)).toEqual([1, 2, 3, 4, 5])
    expect(second.slice(0, 3)).toEqual(first)
  })

  it('renvoie le même tableau si rien n’est ajouté', () => {
    const current = mergeEvents([], [ev(1), ev(2)])
    expect(mergeEvents(current, [ev(1), ev(2)])).toBe(current)
  })
})

describe('parseEventFrame', () => {
  it('rejette JSON illisible, autre run et seq invalide', () => {
    expect(parseEventFrame('{', RUN)).toBeNull()
    expect(parseEventFrame(JSON.stringify(ev(1, 'node_started', { run_id: 'run_autre' })), RUN)).toBeNull()
    expect(parseEventFrame(JSON.stringify({ ...ev(1), seq: 0 }), RUN)).toBeNull()
    expect(parseEventFrame(JSON.stringify(ev(7)), RUN)?.seq).toBe(7)
  })
})

describe('SseRunEventStream (EventSource simulé)', () => {
  it('ouvre /api/runs/{id}/events, expose l’état et trie un lot reçu dans le désordre', () => {
    const stream = sseStream()
    stream.start()
    expect(stream.getSnapshot().status).toBe('connecting')
    expect(FakeEventSource.last().url).toBe(`/api/runs/${RUN}/events`)
    FakeEventSource.last().open()
    expect(stream.getSnapshot().status).toBe('open')

    for (const seq of [2, 1, 3, 3]) FakeEventSource.last().send(ev(seq))
    vi.advanceTimersByTime(60)
    expect(seqs(stream.getSnapshot().events)).toEqual([1, 2, 3])
    expect(stream.getSnapshot().lastSeq).toBe(3)
    expect(stream.getSnapshot().ignored).toBe(1)
  })

  it('reprend après coupure depuis le dernier seq, sans doublon ni perte', () => {
    const stream = sseStream()
    stream.start()
    const first = FakeEventSource.last()
    first.open()
    for (const seq of [1, 2, 3]) first.send(ev(seq))
    first.fail()
    expect(first.closed).toBe(true)
    expect(stream.getSnapshot().status).toBe('reconnecting')
    expect(seqs(stream.getSnapshot().events)).toEqual([1, 2, 3]) // rien de perdu pendant la coupure

    vi.advanceTimersByTime(999)
    expect(FakeEventSource.instances).toHaveLength(1)
    vi.advanceTimersByTime(1)
    const second = FakeEventSource.last()
    expect(second.url).toBe(`/api/runs/${RUN}/events?last_seq=3`)
    second.open()
    // un serveur qui renvoie un événement déjà reçu : ignoré
    for (const seq of [3, 4, 5]) second.send(ev(seq))
    vi.advanceTimersByTime(60)
    expect(seqs(stream.getSnapshot().events)).toEqual([1, 2, 3, 4, 5])
    expect(stream.getSnapshot().status).toBe('open')
  })

  it('délai de reconnexion croissant et borné, puis abandon après maxAttempts', () => {
    expect([1, 2, 3, 4, 5].map((n) => reconnectDelay(n, 1000, 8000))).toEqual([1000, 2000, 4000, 8000, 8000])
    const stream = sseStream()
    stream.start()
    for (const delay of [1000, 2000, 4000, 8000]) {
      FakeEventSource.last().fail()
      expect(stream.getSnapshot().status).toBe('reconnecting')
      const count = FakeEventSource.instances.length
      vi.advanceTimersByTime(delay - 1)
      expect(FakeEventSource.instances).toHaveLength(count)
      vi.advanceTimersByTime(1)
      expect(FakeEventSource.instances).toHaveLength(count + 1)
    }
    FakeEventSource.last().fail()
    expect(stream.getSnapshot().status).toBe('closed')
    expect(stream.getSnapshot().error).toMatch(/4 tentatives/)
  })

  it('s’arrête sur run_completed : flux fermé, pas de reconnexion', () => {
    const stream = sseStream()
    stream.start()
    const source = FakeEventSource.last()
    source.open()
    source.send(ev(1, 'run_started'))
    source.send(ev(2, 'run_completed'))
    // fin de flux côté serveur : l'erreur de fermeture ne doit pas relancer de connexion
    source.fail()
    vi.advanceTimersByTime(60_000)
    expect(source.closed).toBe(true)
    expect(FakeEventSource.instances).toHaveLength(1)
    expect(stream.getSnapshot()).toMatchObject({ ended: true, status: 'closed', lastSeq: 2 })
  })

  it('s’arrête aussi sur run_failed', () => {
    const stream = sseStream()
    stream.start()
    FakeEventSource.last().send(ev(1, 'run_failed'))
    expect(stream.getSnapshot().ended).toBe(true)
    expect(FakeEventSource.last().closed).toBe(true)
  })

  it('compte les trames illisibles sans les afficher', () => {
    const stream = sseStream()
    stream.start()
    FakeEventSource.last().send('pas du json')
    vi.advanceTimersByTime(60)
    expect(stream.getSnapshot().events).toHaveLength(0)
    expect(stream.getSnapshot().ignored).toBe(1)
  })
})

describe('ScenarioRunEventStream (mode Exemples)', () => {
  it('instantané : tout le scénario d’un coup, terminé', () => {
    const stream = new ScenarioRunEventStream(DEMO_RUN_SCENARIO, { speed: 'instant' })
    stream.start()
    expect(stream.getSnapshot().events).toHaveLength(DEMO_RUN_SCENARIO.length)
    expect(stream.getSnapshot()).toMatchObject({ ended: true, status: 'closed' })
  })

  it('x4 rejoue quatre fois plus vite que x1', () => {
    const [a, b] = DEMO_RUN_SCENARIO.slice(4, 6) // écart réel de 2 s
    expect(replayDelay(a, b, 1)).toBe(2000)
    expect(replayDelay(a, b, 4)).toBe(500)

    const play = (speed: 1 | 4) => {
      const stream = new ScenarioRunEventStream(DEMO_RUN_SCENARIO, { speed })
      stream.start()
      vi.advanceTimersByTime(5000)
      const count = stream.getSnapshot().events.length
      stream.stop()
      return count
    }
    expect(play(4)).toBeGreaterThan(play(1))
  })

  it('coupure simulée : « reconnexion », puis reprise depuis le dernier seq sans doublon ni perte', () => {
    const stream = new ScenarioRunEventStream(DEMO_RUN_SCENARIO, { speed: 4 })
    stream.start()
    vi.advanceTimersByTime(3000)
    const before = stream.getSnapshot().events.length
    expect(before).toBeGreaterThan(2)

    stream.simulateDrop()
    expect(stream.getSnapshot().status).toBe('reconnecting')
    vi.advanceTimersByTime(300)
    expect(stream.getSnapshot().events).toHaveLength(before) // rien n'arrive pendant la coupure, rien n'est perdu

    vi.advanceTimersByTime(120_000)
    const after = stream.getSnapshot()
    expect(after.ended).toBe(true)
    expect(seqs(after.events)).toEqual(seqs(DEMO_RUN_SCENARIO))
    expect(after.ignored).toBe(2) // les 2 doublons renvoyés à la reprise
  })

  it('changer de vitesse en cours de route accélère la suite', () => {
    const stream = new ScenarioRunEventStream(DEMO_RUN_SCENARIO, { speed: 1 })
    stream.start()
    stream.setSpeed('instant')
    expect(stream.getSnapshot().ended).toBe(true)
  })
})
