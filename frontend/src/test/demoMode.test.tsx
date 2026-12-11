import { screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { DEMO_MODE } from '../data/demoMode'
import { fillAndCreate } from './generateForm'
import { preload, renderApp } from './render'

beforeAll(preload.generate)

afterEach(() => {
  DEMO_MODE.enabled = false
  vi.unstubAllGlobals()
})

describe('mode démo (VITE_DEMO=true)', () => {
  it('le formulaire rejoue la génération enregistrée, sans lancer de run sur le back', async () => {
    DEMO_MODE.enabled = true
    const fetchSpy = vi.fn(async (_url: RequestInfo | URL) => new Response('{}', { status: 500 }))
    vi.stubGlobal('fetch', fetchSpy)
    const { container } = renderApp('/generate', { source: 'api' })

    expect(await screen.findByText('Données de démo')).toBeVisible()
    await fillAndCreate({ name: 'Corsica Ferries' })

    await waitFor(() => expect(container.querySelector('.gb-gen.is-generating')).not.toBeNull())
    const launches = fetchSpy.mock.calls.filter(([url]) => String(url).includes('/api/projects'))
    expect(launches).toHaveLength(0)
  })

  it('désactivé : le formulaire lance une vraie génération', async () => {
    const fetchSpy = vi.fn(async (_url: RequestInfo | URL) => new Response('{}', { status: 404 }))
    vi.stubGlobal('fetch', fetchSpy)
    renderApp('/generate', { source: 'api' })

    expect(screen.queryByText('Données de démo')).toBeNull()
    await fillAndCreate({ name: 'Hôtel' })
    await waitFor(() => expect(fetchSpy.mock.calls.some(([url]) => String(url).includes('/api/projects'))).toBe(true))
  })
})
