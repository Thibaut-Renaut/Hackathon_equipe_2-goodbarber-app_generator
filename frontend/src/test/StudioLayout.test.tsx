import { fireEvent, screen } from '@testing-library/react'
import { beforeAll, describe, expect, it } from 'vitest'
import { renderApp, preload } from './render'
import { setViewportWidth } from './setup'

// pages et téléphone chargés à la demande : importés avant les tests (voir preload dans render.tsx)
beforeAll(preload.studio)

describe('StudioLayout', () => {
  it('affiche les 3 colonnes côte à côte à 1920 px', async () => {
    setViewportWidth(1920)
    renderApp('/studio?replay=instant')
    for (const name of ['Sources & couverture', 'Décisions', 'App']) {
      expect(await screen.findByRole('heading', { level: 2, name })).toBeInTheDocument()
    }
    expect(screen.queryByRole('tablist', { name: 'Colonnes du Studio' })).not.toBeInTheDocument()
    expect(screen.getByTestId('studio-columns')).toBeInTheDocument()
  })

  it('1920 × 1080 (projection) : frise et carte temps/coût en version compacte, pour que les colonnes commencent dans la moitié haute', async () => {
    setViewportWidth(1920)
    renderApp('/studio?replay=instant')
    const summary = await screen.findByRole('region', { name: 'Résumé de la génération' })
    expect(summary).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Détail de la génération' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByTestId('studio-columns')).toBeInTheDocument()
    // dépliable : on retrouve la frise complète
    fireEvent.click(screen.getByRole('button', { name: 'Détail de la génération' }))
    expect(screen.getByRole('button', { name: 'Masquer le détail' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('1440 px : frise et carte temps/coût complètes', async () => {
    setViewportWidth(1440)
    renderApp('/studio?replay=instant')
    expect(await screen.findByRole('heading', { level: 2, name: 'App' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Résumé de la génération' })).not.toBeInTheDocument()
  })

  it.each([768, 1023])('passe en onglets à %i px, sans perte de contenu', async (width) => {
    setViewportWidth(width)
    renderApp('/studio?replay=instant')
    const tablist = await screen.findByRole('tablist', { name: 'Colonnes du Studio' })
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Sources & couverture', 'Décisions', 'App'])
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect((await screen.findAllByText('Site officiel')).length).toBeGreaterThan(0)

    fireEvent.click(tabs[1])
    expect(await screen.findByText(/9 faits extraits/)).toBeInTheDocument()

    // navigation clavier : flèche droite -> onglet App
    fireEvent.keyDown(tablist, { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'App' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'App' })).toHaveFocus()
    expect((await screen.findAllByText('Jardins du Golfe')).length).toBeGreaterThan(0)
  })
})
