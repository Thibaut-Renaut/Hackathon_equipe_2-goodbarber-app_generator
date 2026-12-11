import { fireEvent, screen } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { DATA_SOURCE_STORAGE_KEY } from '../data/DataSourceContext'
import { renderApp, preload } from './render'

// pages et téléphone chargés à la demande : importés avant les tests (voir preload dans render.tsx)
beforeAll(preload.studio)

describe('sélecteur de source', () => {
  it('« Exemples » par défaut, avec le bandeau', async () => {
    renderApp('/studio', { source: undefined })
    expect(await screen.findByRole('radio', { name: 'Exemples' })).toBeChecked()
    expect(screen.getByRole('note', { name: "Données d'exemple" })).toBeVisible()
  })

  it('bascule de l’API vers les fixtures : bandeau et données d’exemple apparaissent', async () => {
    renderApp('/studio?replay=instant', { source: 'api' })
    expect(screen.getByRole('radio', { name: 'API' })).toBeChecked()
    expect(screen.queryByRole('note', { name: "Données d'exemple" })).not.toBeInTheDocument()
    // en mode API sans projet choisi : état vide explicite, aucune donnée inventée
    expect((await screen.findAllByText('Aucun projet sélectionné')).length).toBeGreaterThan(0)
    expect(screen.queryByText('Jardins du Golfe')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'Exemples' }))

    expect(screen.getByRole('note', { name: "Données d'exemple" })).toBeVisible()
    expect((await screen.findAllByText('Jardins du Golfe')).length).toBeGreaterThan(0)
    expect(window.localStorage.getItem(DATA_SOURCE_STORAGE_KEY)).toBe('fixtures')
  })

  it('en mode API, lit l’artefact sur la route provisoire et affiche l’erreur normalisée', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/api/health') return new Response(JSON.stringify({ status: 'ok', schema_version: '2.0.0' }))
      return new Response(JSON.stringify({ detail: 'Not Found' }), { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)
    renderApp('/studio/charte?project=prj_x', { source: 'api' })
    expect(await screen.findByText('Impossible de charger ces données')).toBeInTheDocument()
    expect(screen.getByText('code : not_found')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/projects/prj_x/artifacts/brand_design/latest', expect.anything())
  })
})
