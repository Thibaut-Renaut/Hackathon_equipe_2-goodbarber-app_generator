import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { contrastRatio, WCAG_AA } from '../features/blueprint/contrast'
import { AURORA_MAX_STRENGTH, AURORA_PALETTES, supportsFlutedBackdrop } from '../features/create/aurora'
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
    expect(sceneCopy('research', empty, context)).toEqual({ headline: 'Looking for you online', secondary: 'Searching the web for your business' })
    expect(sceneCopy('building', empty, context).secondary).toBe('Setting up your sections')

    const done = progressAt(DEMO_RUN_SCENARIO.length).progress
    expect(sceneCopy('research', done, context).secondary).toMatch(/^We (noted \d+ facts? about you|read \d+ pages?)$/)
    expect(sceneCopy('building', done, context).secondary).toBe('We made 2 changes in GoodBarber')
    expect(sceneCopy('ready', done, context)).toEqual({ headline: 'Your app is ready', secondary: 'This is an example: no real app was created.' })
    expect(sceneCopy('ready', done, { demo: false, previewAvailable: true }).secondary).toBe('It has been created in GoodBarber.')
  })

  it('pastilles de l’étape Research : domaines des sources retenues, sans les sources écartées', () => {
    const { run } = progressAt(DEMO_RUN_SCENARIO.length)
    const chips = sourceChips(run.liveSources).map((chip) => chip.label)
    expect(chips).toContain('jardins-du-golfe.example')
    expect(chips).not.toContain('jardins-du-golfe-paris.example')
  })

  it('nom montré à l’étape « Your info » : le nom saisi, sinon le domaine du site', () => {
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

describe('fond aurore', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const stub = (supports: boolean, userAgent: string, brands?: string[]) => {
    vi.stubGlobal('CSS', { supports: () => supports })
    vi.stubGlobal('navigator', { userAgent, userAgentData: brands ? { brands: brands.map((brand) => ({ brand })) } : undefined })
  }

  it('effet cannelé seulement dans Chromium (Chrome, Edge) ; repli ailleurs', () => {
    stub(true, 'Mozilla/5.0 Chrome/140.0 Safari/537.36 Edg/140.0', ['Chromium', 'Microsoft Edge'])
    expect(supportsFlutedBackdrop()).toBe(true)
    stub(true, 'Mozilla/5.0 (Windows NT 10.0; rv:140.0) Gecko/20100101 Firefox/140.0')
    expect(supportsFlutedBackdrop()).toBe(false)
    stub(true, 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15')
    expect(supportsFlutedBackdrop()).toBe(false)
    stub(false, 'Mozilla/5.0 Chrome/140.0', ['Chromium'])
    expect(supportsFlutedBackdrop()).toBe(false)
  })

  it('contraste AA du texte sur le fond, au pire cas (couleur la plus forte, intensité maximale)', () => {
    const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
    const toHex = (values: number[]) => `#${values.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
    // couleur sur blanc à l'intensité maximale, puis voile blanc à 22 % (generate.css, .gb-aurora-glass)
    const composite = (hex: string) => {
      const onWhite = channels(hex).map((c) => c * AURORA_MAX_STRENGTH + 255 * (1 - AURORA_MAX_STRENGTH))
      return toHex(onWhite.map((c) => c * 0.78 + 255 * 0.22))
    }
    for (const color of Object.values(AURORA_PALETTES).flat()) {
      const background = composite(color)
      expect(contrastRatio('#1c2a39', background), `phrase principale sur ${color}`).toBeGreaterThanOrEqual(WCAG_AA)
      expect(contrastRatio('#3f4754', background), `ligne secondaire sur ${color}`).toBeGreaterThanOrEqual(WCAG_AA)
    }
  })
})
