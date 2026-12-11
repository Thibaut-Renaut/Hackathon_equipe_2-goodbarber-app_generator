/**
 * P10I : logs simplifiés en direct, chronomètre d'étape, rythme, e-mail « prévenez-moi » et QR code (préparés).
 */
import { act, fireEvent, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import recorded from '../data/corsica-ferries-final.json'
import { devPreviews, isValidEmail, notifyEmailMode, safeHttpsUrl } from '../features/create/capabilities'
import { currentStage, formatElapsed, LIVE_LOG_PACING, liveLogLines, logGapMs, STAGE_LABELS, type LiveLogLine } from '../features/create/liveLog'
import { SCENE_PACING } from '../features/create/scene'
import { useLiveLog, useStageTimer, useThrottledAnnouncement } from '../features/create/useLiveLog'
import type { AppBlueprint, WorkflowEvent } from '../types/generated'
import { fillForm } from './generateForm'
import { preload, renderApp } from './render'

beforeAll(preload.generate)

const events = recorded.events.map((event) => ({ ...event, run_id: recorded.run.run_id, schema_version: '2.0.0' })) as WorkflowEvent[]
const blueprint = (recorded.artifacts as Record<string, unknown>)['app_blueprint:v1'] as AppBlueprint
const names = new Map(blueprint.sections.map((section) => [section.section_id, section.title]))
const context = { sectionName: (id: string) => names.get(id) ?? null, fontName: blueprint.theme.fonts.heading, sectionCount: blueprint.sections.length }

let seq = 0
const ev = (type: WorkflowEvent['type'], node: string, data?: WorkflowEvent['data'], extra: Partial<WorkflowEvent> = {}): WorkflowEvent => ({
  schema_version: '2.0.0',
  run_id: 'run_test',
  seq: ++seq,
  ts: new Date(Date.UTC(2026, 11, 11, 4, 0, seq)).toISOString(),
  type,
  node,
  message: '',
  data,
  ...extra,
})

describe('logs simplifiés : traduction des événements réels (liveLog.ts)', () => {
  const lines = liveLogLines(events, context)
  const texts = lines.map((line) => line.text)

  it('run Corsica Ferries : une ligne courte par événement marquant, dans l’ordre', () => {
    expect(texts).toEqual([
      'Démarrage',
      'corsica-ferries.fr trouvé',
      '12 sources trouvées',
      'Lecture de corsica-ferries.co.uk',
      '14 pages lues',
      'Lecture des détails',
      'Choix de vos couleurs',
      '928 informations relevées',
      'Comblement des manques',
      'Compréhension de votre activité',
      'Plan de votre app',
      'Rédaction de vos contenus',
      '7 rubriques prévues',
      '47 modifications préparées',
      'En attente de validation',
      'Validé',
      'Nom de votre app',
      'Réglage du design',
      'Couleurs appliquées',
      `Police\u00A0: ${blueprint.theme.fonts.heading}`,
      'Menu en place',
      'Rubrique Liaisons créée',
      '16 pages ajoutées',
      'Rubrique Destinations créée',
      '19 pages ajoutées',
      'Rubrique FAQ créée',
      '24 pages ajoutées',
      'Rubrique Photos créée',
      '25 pages ajoutées',
      'Rubrique À propos créée',
      '26 pages ajoutées',
      'Rubrique Contact créée',
      '27 pages ajoutées',
      'Réglage du design',
      'Aperçu capturé',
      'Score qualité\u00A0: 93,5/100',
      'Terminé',
    ])
  })

  it('chaque ligne vient d’un événement réel (seq existant), 1 à 4 mots hors données du site', () => {
    const seqs = new Set(events.map((event) => event.seq))
    for (const line of lines) {
      expect(seqs.has(line.seq)).toBe(true)
      expect(seqs.has(Number(line.key.replace('log-', '')))).toBe(true)
      expect(line.text.split(' ').length).toBeLessThanOrEqual(4)
    }
    expect(liveLogLines([])).toEqual([])
  })

  it('faits : un seul nombre, à la fin (consolidation) ; pas de chiffre pendant l’extraction', () => {
    const facts = texts.filter((text) => /information|détail/i.test(text))
    expect(facts).toEqual(['Lecture des détails', '928 informations relevées'])
  })

  it('ignore les événements techniques (étapes, avertissements, coûts, artefacts internes, contexte)', () => {
    const ignored = [
      ev('node_started', 'crawl'),
      ev('node_completed', 'crawl'),
      ev('warning', 'crawl', { code: 'auth_error', provider: 'firecrawl' }),
      ev('cost_update', 'report', { llm_calls: 32 }),
      ev('artifact_created', 'crawl', { type: 'crawl_report' }),
      ev('decision_explained', 'business_dna', { available: 1047, selected: 400 }),
      ev('source_discovered', 'source_discovery', { status: 'rejected', url: 'https://spam.example/' }),
      ev('sync_operation', 'goodbarber_sync', { tool: 'content_add', status: 'failed' }),
    ]
    expect(liveLogLines(ignored)).toEqual([])
  })

  it('regroupe les événements répétitifs qui se suivent sur une seule ligne, mise à jour', () => {
    const batch = [1, 2, 3].map((i) => ev('source_discovered', 'source_discovery', { url: `https://www.site${i}.example/` }))
    const result = liveLogLines(batch)
    expect(result.map((line) => line.text)).toEqual(['site1.example trouvé', '3 sources trouvées'])
    const grown = liveLogLines([...batch, ev('source_discovered', 'source_discovery', { domain: 'site4.example' })])
    expect(grown.map((line) => line.text)).toEqual(['site1.example trouvé', '4 sources trouvées'])
    // la ligne garde sa clé : elle se met à jour sans en créer une nouvelle
    expect(grown[1].key).toBe(result[1].key)
  })

  it('données du site gardées dans leur langue ; repli sans nom de rubrique ni police', () => {
    const add = ev('sync_operation', 'goodbarber_sync', { tool: 'content.add_section', status: 'verified', target: 'sec_x' })
    expect(liveLogLines([add], { sectionName: () => 'Liaisons maritimes' })[0].text).toBe('Rubrique Liaisons maritimes créée')
    expect(liveLogLines([add])[0].text).toBe('Rubrique créée')
    expect(liveLogLines([ev('sync_operation', 'goodbarber_sync', { tool: 'fonts.apply_palette', status: 'verified' })])[0].text).toBe('Polices appliquées')
    expect(liveLogLines([ev('run_failed', 'pipeline')])[0].text).toBe('Arrêté')
  })

  it('un événement rejoué deux fois (reprise après coupure) ne crée pas de ligne en plus', () => {
    const first = ev('review_required', 'sync_approval')
    expect(liveLogLines([first, first]).map((line) => line.text)).toEqual(['En attente de validation'])
  })
})

describe('chronomètre d’étape', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('étape en cours : nom compréhensible, jamais le nom technique ; aucune une fois l’étape finie', () => {
    const start = ev('node_started', 'semantic_extraction')
    expect(currentStage([start])).toMatchObject({ node: 'semantic_extraction', label: 'Extraction des détails', startedAt: start.ts })
    expect(currentStage([start, ev('node_completed', 'semantic_extraction')])).toBeNull()
    // nœud sans nom client : pas de chronomètre
    expect(currentStage([ev('node_started', 'review_dna')])).toBeNull()
    for (const label of Object.values(STAGE_LABELS)) expect(label).not.toMatch(/_/)
    // étapes en parallèle : la plus récente encore ouverte
    const brand = ev('node_started', 'brand_extraction')
    const semantic = ev('node_started', 'semantic_extraction')
    expect(currentStage([brand, semantic, ev('node_completed', 'brand_extraction')])?.node).toBe('semantic_extraction')
    expect(currentStage([semantic, ev('run_completed', 'pipeline')])).toBeNull()
  })

  it('run réel : l’attente de content_architecture affiche « Organisation de vos contenus »', () => {
    const upTo = events.filter((event) => event.seq <= 96)
    expect(currentStage(upTo)?.label).toBe('Organisation de vos contenus')
  })

  it('démarre au node_started (heure du backend), tourne, s’arrête au node_completed', () => {
    vi.setSystemTime(new Date('2026-12-11T04:01:00Z'))
    const start = { ...ev('node_started', 'app_architect'), ts: '2026-12-11T04:00:00Z' }
    const { result, rerender } = renderHook(({ list }: { list: WorkflowEvent[] }) => useStageTimer(currentStage(list), true), { initialProps: { list: [start] } })
    act(() => vi.advanceTimersByTime(0))
    expect(formatElapsed(result.current!)).toBe('1:00')
    act(() => vi.advanceTimersByTime(12_000))
    expect(formatElapsed(result.current!)).toBe('1:12')
    rerender({ list: [start, ev('node_completed', 'app_architect')] })
    expect(result.current).toBeNull()
  })

  it('mode Exemples : compte à partir de la réception de l’événement (horodatages anciens)', () => {
    const start = { ...ev('node_started', 'crawl'), ts: '2020-01-01T00:00:00Z' }
    const { result } = renderHook(() => useStageTimer(currentStage([start]), false))
    act(() => vi.advanceTimersByTime(0))
    expect(result.current).toBe(0)
    act(() => vi.advanceTimersByTime(3000))
    expect(result.current).toBe(3000)
  })

  it('format m:ss, puis h:mm:ss', () => {
    expect(formatElapsed(0)).toBe('0:00')
    expect(formatElapsed(72_400)).toBe('1:12')
    expect(formatElapsed(3_725_000)).toBe('1:02:05')
    expect(formatElapsed(-5)).toBe('0:00')
  })
})

describe('rythme des logs', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())
  const line = (i: number): LiveLogLine => ({ key: `log-${i}`, text: `Line ${i}`, seq: i, notable: true })

  it('mode Exemples : 0,6 s par ligne en x1, 0,15 s en x4, rien en instantané ; mode API : aucune attente', () => {
    expect(LIVE_LOG_PACING.demoGapMs).toBe(600)
    expect(logGapMs(true, 1)).toBe(600)
    expect(logGapMs(true, undefined)).toBe(600)
    expect(logGapMs(true, 4)).toBe(150)
    expect(logGapMs(true, 'instant')).toBe(0)
    expect(logGapMs(false, 1)).toBe(0)
    // file des phrases de la scène : 1,5 s → 0,6 s en mode Exemples ; mode API inchangé
    expect(SCENE_PACING.minBeatMs).toBe(600)
    expect(SCENE_PACING.liveMinBeatMs).toBe(600)
  })

  it('file à 600 ms : une ligne de plus toutes les 600 ms, jamais plus vite', () => {
    const lines = [1, 2, 3].map(line)
    const { result } = renderHook(() => useLiveLog(lines, 600))
    expect(result.current.map((item) => item.text)).toEqual(['Line 1'])
    act(() => vi.advanceTimersByTime(599))
    expect(result.current).toHaveLength(1)
    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toHaveLength(2)
    act(() => vi.advanceTimersByTime(600))
    expect(result.current).toHaveLength(3)
  })

  it('mode API : chaque ligne dès son événement', () => {
    const { result, rerender } = renderHook(({ lines }: { lines: LiveLogLine[] }) => useLiveLog(lines, 0), { initialProps: { lines: [line(1)] } })
    rerender({ lines: [1, 2, 3, 4].map(line) })
    expect(result.current).toHaveLength(4)
  })

  it('lecteurs d’écran : au plus une annonce toutes les 5 s, la plus récente l’emporte', () => {
    const { result, rerender } = renderHook(({ text }: { text: string }) => useThrottledAnnouncement(text), { initialProps: { text: 'Démarrage' } })
    act(() => vi.advanceTimersByTime(0))
    expect(result.current).toBe('Démarrage')
    rerender({ text: 'Found a.example' })
    rerender({ text: '12 sources trouvées' })
    act(() => vi.advanceTimersByTime(4999))
    expect(result.current).toBe('Démarrage')
    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toBe('12 sources trouvées')
  })
})

describe('e-mail et QR code : préparés, invisibles par défaut', () => {
  it('paramètres de développement ignorés hors développement ; liens https seulement', () => {
    const params = new URLSearchParams('capabilities=email&qr=https://exemple.goodbarber.app')
    expect(devPreviews(params, false)).toEqual({ email: false, qrUrl: null })
    expect(devPreviews(params, true)).toEqual({ email: true, qrUrl: 'https://exemple.goodbarber.app/' })
    expect(safeHttpsUrl('http://exemple.goodbarber.app')).toBeNull()
    expect(safeHttpsUrl('javascript:alert(1)')).toBeNull()
  })

  it('format de l’adresse e-mail', () => {
    expect(isValidEmail('marie@exemple.fr')).toBe(true)
    expect(isValidEmail('  marie@exemple.fr ')).toBe(true)
    for (const bad of ['', 'marie', 'marie@', '@exemple.fr', 'marie@exemple', 'ma rie@exemple.fr']) expect(isValidEmail(bad)).toBe(false)
  })

  it('mode du champ : Exemples toujours simulé ; API caché tant que emailWhenReady est faux', () => {
    expect(notifyEmailMode({ demo: true, enabled: false, devPreview: false })).toBe('simulated')
    expect(notifyEmailMode({ demo: true, enabled: true, devPreview: false })).toBe('simulated')
    expect(notifyEmailMode({ demo: false, enabled: false, devPreview: false })).toBe('hidden')
    expect(notifyEmailMode({ demo: false, enabled: true, devPreview: false })).toBe('live')
    expect(notifyEmailMode({ demo: false, enabled: false, devPreview: true })).toBe('simulated')
  })

  it('mode Exemples, sans paramètre : logs et champ visibles, format vérifié, envoi simulé sans réseau ni stockage', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    renderApp('/generate?replay=instant')
    fireEvent.click(await fillForm({ name: 'Hôtel' }))
    expect(await screen.findByTestId('live-log-current')).toBeInTheDocument()
    const field = await screen.findByLabelText("Laissez votre e-mail, nous vous préviendrons quand votre app sera prête.")
    expect(screen.getByText('Utilisé uniquement pour cet envoi.')).toBeInTheDocument()
    fireEvent.change(field, { target: { value: 'marie@' } })
    fireEvent.click(screen.getByRole('button', { name: 'Me prévenir' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Saisissez une adresse e-mail valide.')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    setItem.mockClear()
    fireEvent.change(field, { target: { value: 'marie@exemple.fr' } })
    fireEvent.click(screen.getByRole('button', { name: 'Me prévenir' }))
    expect(await screen.findByText("C’est noté, nous vous écrirons dès qu’elle sera prête.")).toBeInTheDocument()
    // simulation : aucun appel réseau, l'adresse n'est écrite nulle part
    expect(fetchSpy).not.toHaveBeenCalled()
    for (const call of setItem.mock.calls) expect(String(call[1])).not.toContain('marie@exemple.fr')
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('marie@exemple.fr')
    expect(document.body.innerHTML).not.toContain('marie@exemple.fr')
    fetchSpy.mockRestore()
    setItem.mockRestore()
  })

  it('QR code : absent sans lien réel (run enregistré), présent avec ?qr= en développement', async () => {
    const first = renderApp('/generate?examples=corsica-ferries-final&view=final')
    await screen.findByRole('region', { name: 'Score de préparation' })
    expect(screen.queryByTestId('app-qr')).toBeNull()
    first.unmount()
    renderApp('/generate?examples=corsica-ferries-final&view=final&qr=https://exemple.goodbarber.app')
    const qr = await screen.findByTestId('app-qr')
    expect(qr).toHaveTextContent('Scannez pour ouvrir votre app sur votre téléphone')
    expect(qr.querySelector('svg')).toHaveAttribute('data-url', 'https://exemple.goodbarber.app/')
    expect(qr.querySelector('path')!.getAttribute('d')!.length).toBeGreaterThan(100)
  })
})
