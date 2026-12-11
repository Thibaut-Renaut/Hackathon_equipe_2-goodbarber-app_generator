import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clientProgress } from '../features/create/clientSteps'
import { beatsBetween, introName, SCENE_PACING, sceneCopy, sourceChips, targetBeat, type SceneBeat } from '../features/create/scene'
import { usePacedBeats } from '../features/create/usePacedBeats'
import { deriveRunState } from '../features/run/derive'
import { DEMO_RUN_SCENARIO } from '../fixtures/scenarios/demoRun'

const progressAt = (count: number) => {
  const events = DEMO_RUN_SCENARIO.slice(0, count)
  return { progress: clientProgress(deriveRunState(events), events), run: deriveRunState(events) }
}
const indexOfType = (type: string) => DEMO_RUN_SCENARIO.findIndex((event) => event.type === type)

describe('scène : beats', () => {
  it('beat visé par l’avancement réel (validation, fin, échec)', () => {
    expect(targetBeat(progressAt(1).progress)).toBe('info')
    expect(targetBeat(progressAt(indexOfType('review_required') + 1).progress)).toBe('review')
    expect(targetBeat(progressAt(DEMO_RUN_SCENARIO.length).progress)).toBe('ready')
  })

  it('les étapes sautées sont rejouées dans l’ordre ; l’échec remplace la suite', () => {
    expect(beatsBetween('info', 'building')).toEqual(['research', 'design', 'building'])
    expect(beatsBetween('info', 'review')).toEqual(['research', 'design', 'review'])
    expect(beatsBetween('review', 'building')).toEqual(['building'])
    expect(beatsBetween('building', 'ready')).toEqual(['ready'])
    expect(beatsBetween('review', 'ready')).toEqual(['building', 'ready'])
    expect(beatsBetween('research', 'failed')).toEqual(['failed'])
    expect(beatsBetween('design', 'design')).toEqual([])
  })

  it('phrases : chiffres seulement s’ils viennent des événements, sinon phrase générale', () => {
    const empty = progressAt(1).progress
    const context = { demo: true, previewAvailable: false }
    expect(sceneCopy('research', empty, context)).toEqual({ headline: 'Nous vous cherchons en ligne', secondary: 'Nous cherchons votre activité sur le web' })
    expect(sceneCopy('building', empty, context).secondary).toBe('Nous préparons vos rubriques')

    const done = progressAt(DEMO_RUN_SCENARIO.length).progress
    expect(sceneCopy('research', done, context).secondary).toMatch(/^Nous avons (relevé \d+ informations? à votre sujet|lu \d+ pages?)$/)
    expect(sceneCopy('building', done, context).secondary).toBe('Nous avons fait 2 modifications dans GoodBarber')
    expect(sceneCopy('ready', done, context)).toEqual({ headline: 'Votre app est prête', secondary: 'Ceci est un exemple\u00A0: aucune app réelle n’a été créée' })
    expect(sceneCopy('ready', done, { demo: false, previewAvailable: true }).secondary).toBe('Elle a été créée dans GoodBarber')
  })

  it('pastilles de l’étape Research : domaines des sources retenues, sans les sources écartées', () => {
    const { run } = progressAt(DEMO_RUN_SCENARIO.length)
    const chips = sourceChips(run.liveSources).map((chip) => chip.label)
    expect(chips).toContain('jardins-du-golfe.example')
    expect(chips).not.toContain('jardins-du-golfe-paris.example')
  })

  it('nom montré à l’étape « Vos infos » : le nom saisi, sinon le domaine du site', () => {
    expect(introName('  Hôtel  ', null)).toBe('Hôtel')
    expect(introName('', 'https://www.hotel.example/')).toBe('hotel.example')
    expect(introName('', null)).toBeNull()
  })
})

describe('scène : file d’attente des phrases (usePacedBeats)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    SCENE_PACING.minBeatMs = 1500
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('ne change jamais plus vite que toutes les 1,5 s, étapes sautées comprises', () => {
    const { result, rerender } = renderHook(({ target }: { target: SceneBeat }) => usePacedBeats(target), { initialProps: { target: 'info' as SceneBeat } })
    expect(result.current).toBe('info')
    // tout arrive d'un coup (rejeu instantané) : la validation est déjà demandée
    rerender({ target: 'review' })
    act(() => vi.advanceTimersByTime(1499))
    expect(result.current).toBe('info')
    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toBe('research')
    act(() => vi.advanceTimersByTime(1000))
    expect(result.current).toBe('research')
    act(() => vi.advanceTimersByTime(500))
    expect(result.current).toBe('design')
    act(() => vi.advanceTimersByTime(1500))
    expect(result.current).toBe('review')
    rerender({ target: 'ready' })
    act(() => vi.advanceTimersByTime(1500))
    expect(result.current).toBe('building')
    act(() => vi.advanceTimersByTime(1500))
    expect(result.current).toBe('ready')
  })

  it('un échec remplace ce qui reste en file (après la durée minimale de la phrase en cours)', () => {
    const { result, rerender } = renderHook(({ target }: { target: SceneBeat }) => usePacedBeats(target), { initialProps: { target: 'info' as SceneBeat } })
    rerender({ target: 'building' })
    rerender({ target: 'failed' })
    act(() => vi.advanceTimersByTime(1500))
    expect(result.current).toBe('failed')
    act(() => vi.advanceTimersByTime(5000))
    expect(result.current).toBe('failed')
  })
})
