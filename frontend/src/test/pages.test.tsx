import { screen, within } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { NAV_ITEMS } from '../app/navigation'
import { renderApp, preload } from './render'

// pages et téléphone chargés à la demande : importés avant les tests (voir preload dans render.tsx)
beforeAll(preload.studio)

const PAGES = [
  { path: '/studio/nouveau', title: 'Nouveau projet', fixtureText: /Jardins du Golfe/ },
  // rejeu instantané : la colonne App n'affiche le blueprint qu'une fois annoncé par le run
  { path: '/studio?replay=instant', title: 'Studio', fixtureText: /Face au golfe d'Ajaccio/ },
  { path: '/studio/business-dna', title: 'ADN de l’activité', fixtureText: /Familles en vacances/ },
  { path: '/studio/charte', title: 'Charte', fixtureText: /#1F5E4B/ },
  { path: '/studio/review', title: 'Validation et synchronisation', fixtureText: /approved/ },
  { path: '/studio/rapport', title: 'Rapport', fixtureText: /passed_with_warnings/ },
]

describe('pages sur fixtures', () => {
  it.each(PAGES)('$path s’affiche avec le bandeau et les données d’exemple', async ({ path, title, fixtureText }) => {
    renderApp(path)
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    expect(screen.getByRole('note', { name: "Données d'exemple" })).toBeVisible()
    expect((await screen.findAllByText(fixtureText)).length).toBeGreaterThan(0)
    // aucune erreur de chargement des artefacts (seul /api/health est injoignable en test)
    expect(screen.queryByText('Impossible de charger ces données')).not.toBeInTheDocument()
  })

  it('la navigation liste les 6 écrans, sans /_ui', () => {
    renderApp('/studio')
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' })
    const links = within(nav).getAllByRole('link')
    expect(links.map((link) => link.textContent)).toEqual(NAV_ITEMS.map((item) => item.label))
    expect(links.some((link) => link.getAttribute('href')?.includes('/_ui'))).toBe(false)
  })

  it('/studio/_ui affiche les composants de base', async () => {
    renderApp('/studio/_ui')
    expect(await screen.findByRole('heading', { level: 1, name: 'Design system' })).toBeInTheDocument()
    for (const name of ['Origines (OriginBadge)', 'Boutons', 'Badges', 'Onglets', 'Info-bulle', 'Chargement', 'État vide', 'Erreur']) {
      expect(screen.getByRole('heading', { name })).toBeInTheDocument()
    }
    expect(screen.getByRole('tablist', { name: 'Exemple d’onglets' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('timeout')
    // page de revue visuelle sans donnée métier : pas de bandeau, même en mode Exemples
    expect(screen.queryByRole('note', { name: "Données d'exemple" })).not.toBeInTheDocument()
  })

  it.each(['nouveau', 'business-dna', 'charte', 'review', 'rapport', '_ui'])(
    'l’ancienne adresse /%s redirige vers /studio/%s en gardant les paramètres',
    async (page) => {
      const { router } = renderApp(`/${page}?project=prj_x&run=run_y`)
      await screen.findAllByRole('heading', { level: 1 })
      expect(router.state.location.pathname).toBe(`/studio/${page}`)
      expect(router.state.location.search).toBe('?project=prj_x&run=run_y')
    },
  )

  it('une route inconnue sous /studio affiche « Page introuvable »', async () => {
    renderApp('/studio/nimporte-quoi')
    expect(await screen.findByText('Page introuvable')).toBeInTheDocument()
  })

  it('une route inconnue affiche « Page introuvable »', async () => {
    renderApp('/nimporte-quoi')
    expect(await screen.findByText('Page introuvable')).toBeInTheDocument()
  })
})

describe('indicateur d’état de l’API (P00, conservé)', () => {
  it('affiche « API : ok · schémas v2.0.0 » quand /api/health répond', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ status: 'ok', schema_version: '2.0.0' }), { status: 200 })),
    )
    renderApp('/studio')
    expect(await screen.findByText('API : ok · schémas v2.0.0')).toBeInTheDocument()
  })

  it('affiche « API injoignable » sans backend', async () => {
    renderApp('/studio')
    expect(await screen.findByText(/API injoignable/)).toBeInTheDocument()
  })
})
