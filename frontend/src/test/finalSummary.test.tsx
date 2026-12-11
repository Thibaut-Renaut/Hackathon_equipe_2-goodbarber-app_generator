import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadRecordedRun } from '../data/recordedRun'
import { contrastSummary, reviewItems, syncCounts } from '../features/create/finalSummary'
import { MAX_SOURCE_TILES, SourceGrid } from '../components/create/SourceGrid'
import { renderApp, preload } from './render'
import type { GoodbarberSyncPlan } from '../types/generated'

// pages et téléphone chargés à la demande : importés avant les tests (voir preload dans render.tsx)
beforeAll(preload.generate)

const recorded = '/generate?examples=corsica-ferries-final'

describe('récapitulatif des générations enregistrées', () => {
  it.each(['replay=instant', 'view=final'])('ouvre le véritable run sans backend (%s)', async query => {
    renderApp(recorded + '&' + query, { source: 'api' })
    const panel = await screen.findByRole('region', { name: 'Score de préparation' })
    const view = within(panel)
    expect(await view.findByTestId('readiness-score')).toHaveTextContent('93,5/100')
    expect(view.queryByText('Pas encore calculé')).toBeNull()
    // accessibilité : les 3 contrôles de contraste, ratios visibles d'emblée, aucune note inventée
    expect(view.getByTestId('accessibility-result')).toHaveTextContent('3/3 contrôles de contraste conformes WCAG AA')
    expect(view.getByRole('list', { name: 'Contrôles de contraste' }).textContent).toMatch(/12.87:1 · conforme AA.*10.64:1 · conforme AA.*10.64:1 · conforme AA/)
    expect(panel.textContent).not.toMatch(/grade|\b[ABCD]\/|note/i)
    // sources retenues : 12 carrés (les 17 rejetées absentes), favicon du site lui-même, nouvel onglet
    const grid = within(view.getByRole('region', { name: 'Sources utilisées' }))
    const tiles = grid.getAllByRole('link')
    expect(tiles).toHaveLength(12)
    expect(grid.queryByTestId('source-more')).toBeNull()
    const official = grid.getByRole('link', { name: 'corsica-ferries.fr · site web (s’ouvre dans un nouvel onglet)' })
    expect(official).toHaveAttribute('href', 'https://www.corsica-ferries.fr/')
    expect(official).toHaveAttribute('target', '_blank')
    expect(official).toHaveAttribute('rel', 'noopener noreferrer')
    expect(official).toHaveAttribute('title', 'corsica-ferries.fr · site web')
    expect(official.querySelector('img')).toHaveAttribute('src', 'https://www.corsica-ferries.fr/favicon.ico')
    for (const tile of tiles) expect(tile.querySelector('img')!.getAttribute('src')).toMatch(/^https:\/\/[^/]+\/favicon\.ico$/)
    expect(screen.getByRole('button', { name: 'Ouvrir mon app dans GoodBarber' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'C’est bon' })).not.toBeInTheDocument()
    expect(screen.getByText('Lien d’aperçu absent de cet enregistrement')).toBeVisible()
    const detail = view.getByText('Détail par domaine')
    expect(detail.parentElement).not.toHaveAttribute('open')
    fireEvent.click(detail)
    expect(view.getByText('92,9/100')).toBeVisible()
    expect(view.getByText(/Toutes les rubriques sont accessibles/)).toBeVisible()
    fireEvent.click(view.getByText('Détails de l’accessibilité'))
    expect(view.getByText(/Contrastes AA respectés/)).toBeVisible()
    expect(view.getByText('partiellement conforme').parentElement).toHaveTextContent('Déclaration du site (www.corsica-ferries.fr)')

    // « Avant de publier » : bloquants visibles, informations à fournir repliées, suggestions dans les détails du run
    const reviewRegion = await screen.findByRole('region', { name: 'Avant de publier' })
    const review = within(reviewRegion)
    expect(review.getByRole('heading', { level: 2, name: 'Avant de publier' })).toBeVisible()
    const blocking = within(review.getByRole('region', { name: 'À corriger avant de publier' }))
    // deux bloquants d'emblée (la colonne tient à l'écran repliée), les autres derrière « +2 de plus »
    expect(blocking.getAllByRole('listitem')).toHaveLength(2)
    expect(blocking.getAllByRole('listitem')[0]).toBeVisible()
    expect(blocking.getByRole('button', { name: /Afficher plus/ })).toHaveTextContent('+2 de plus')
    const info = reviewRegion.querySelector('details[data-group="information"]')!
    expect(info).not.toHaveAttribute('open')
    expect(within(info as HTMLElement).getAllByRole('listitem')[0]).not.toBeVisible()
    expect(review.queryByText('Améliorations suggérées')).toBeNull()
    expect(reviewRegion.querySelector('[data-group="suggestions"]')).toBeNull()
    fireEvent.click(review.getByText('Informations à fournir'))
    expect(info).toHaveAttribute('open')
    for (const toggle of review.getAllByRole('button')) fireEvent.click(toggle)
    expect(review.getByText(/Alimenter ou retirer les rubriques/)).toHaveTextContent('Accueil')

    const run = within(screen.getByRole('region', { name: 'Résumé de la génération' }))
    expect(run.getByText(/12 sources qualifiées/)).toHaveTextContent('12 sources qualifiées · 1 047 informations · 6 rubriques créées · 47 opérations · 16 min 48 s')
    const suggestions = run.getByRole('region', { name: 'Améliorations suggérées' })
    expect(suggestions).not.toBeVisible()
    fireEvent.click(run.getByText('Détails de la génération'))
    expect(suggestions).toBeVisible()
    expect(within(suggestions).getByText(/passer le bloc «\sPhotos\s»/)).toBeVisible()
    // regroupement des doublons conservé, sur l'ensemble des trois groupes
    const rows = [...review.getAllByRole('listitem'), ...within(suggestions).getAllByRole('listitem')].map(row => row.textContent!)
    expect(rows.filter(text => /horaires d['’]ouverture/i.test(text))).toHaveLength(1)
    expect(rows.filter(text => /(?:liens?|url).*réservation|lien[s]? profond/i.test(text))).toHaveLength(1)
    expect(rows.filter(text => /informations de contact|fiche de contact|moyens de contact|téléphone.*e-mail/i.test(text))).toHaveLength(1)
    expect(rows.join(' ')).not.toMatch(/generated.proposal|targeted.search|ask.user/i)
    // Sharing a booking or photo keyword does not make an integration or editorial task a duplicate.
    expect(rows.some(text => text.includes('Quels systèmes doivent être intégrés'))).toBe(true)
    expect(rows.some(text => text.includes('collection suffisante de photos'))).toBe(true)
    for (const [label, value] of [['Rubriques conçues','7'], ['Opérations vérifiées','47'], ['Opérations en échec','0'], ['Coût IA','0,18 $US'], ['Captures de l’aperçu','2']]) {
      expect(run.getByText(label).nextElementSibling).toHaveTextContent(value)
    }
    expect(run.queryByText('Coût total')).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('inspecte les champs absents sans transformer le run interrompu en succès', async () => {
    renderApp('/generate?examples=corsica-ferries-incomplete&view=final')
    expect(await screen.findByRole('heading', { name: 'Résumé partiel' })).toBeVisible()
    const view = within(await screen.findByRole('region', { name: 'Score de préparation' }))
    expect(view.getAllByText('Pas encore calculé')).toHaveLength(1)
    // contrastes mesurés avant l'interruption : affichés ; aucune source détaillée : pas de grille
    expect(view.getByTestId('accessibility-result')).toHaveTextContent('3/3 contrôles de contraste conformes WCAG AA')
    expect(view.queryByTestId('source-grid')).toBeNull()
    expect(screen.queryByRole('region', { name: 'Avant de publier' })).toBeNull()
    expect(screen.queryByText('Coût total')).toBeNull()
    expect(await screen.findByText('9 sources qualifiées · 63 informations')).toBeVisible()
    expect(screen.queryByText('Votre app est prête')).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('conserve les événements ordonnés et distingue échecs, opérations ignorées et blocages', async () => {
    const run = await loadRecordedRun(false)
    expect(run.events).toHaveLength(176)
    expect(run.events.at(-1)?.type).toBe('run_completed')
    expect(run.events.every((e, i) => e.run_id === run.run.run_id && e.seq === i + 1)).toBe(true)
    const real = run.artifacts['goodbarber_sync_plan:v3'] as GoodbarberSyncPlan
    const plan = { ...real, operations: real.operations.slice(0, 2).map((op, i) => ({ ...op, status: i ? 'skipped' as const : 'failed' as const })) }
    expect(syncCounts(plan)).toMatchObject({ verified: 0, failed: 1, skipped: 1 })
    expect(reviewItems({ plan }).map(item => item.text)).toEqual(expect.arrayContaining([expect.stringContaining('opération en échec'), expect.stringContaining('opération ignorée')]))
  })
})

describe('accessibilité et sources du récapitulatif', () => {
  it('résume les contrôles de contraste, signale un échec, sinon « Pas encore calculé »', () => {
    const pass = { passes_aa: true }, fail = { passes_aa: false }
    expect(contrastSummary([pass, pass, pass])).toEqual({ text: '3/3 contrôles de contraste conformes WCAG AA', failed: false })
    expect(contrastSummary([pass, fail, pass])).toEqual({ text: '2/3 contrôles de contraste conformes WCAG AA', failed: true })
    expect(contrastSummary([pass, pass, pass], { status: 'failed' }).failed).toBe(true)
    expect(contrastSummary([], { status: 'passed' })).toEqual({ text: 'Contraste conforme WCAG AA', failed: false })
    expect(contrastSummary([], { status: 'failed' })).toEqual({ text: 'Contraste non conforme WCAG AA', failed: true })
    expect(contrastSummary([], null).text).toBeNull()
  })

  it('limite la grille à 12 carrés, initiale si l\'icône échoue, jamais de lien non http(s)', () => {
    const sources = Array.from({ length: 15 }, (_, i) => ({
      source_id: 'src_' + i, url: i === 0 ? 'javascript:alert(1)' : `https://site${i}.example/page`, domain: `site${i}.example`,
      source_type: 'press', status: i === 14 ? 'rejected' : 'crawled',
    }))
    const view = render(<SourceGrid registry={{ sources } as never} />)
    expect(view.getAllByTestId('source-tile')).toHaveLength(MAX_SOURCE_TILES - 1)
    expect(view.getByTestId('source-more')).toHaveTextContent('+3')
    expect(view.getByText('3 autres sources')).toBeInTheDocument()
    expect(view.getAllByRole('link')).toHaveLength(MAX_SOURCE_TILES - 2)
    expect(view.getByRole('img', { name: 'site0.example · presse' })).toHaveTextContent('S')
    const icon = view.getByRole('link', { name: /site1\.example/ }).querySelector('img')!
    fireEvent.error(icon)
    expect(view.getByRole('link', { name: /site1\.example/ })).toHaveTextContent('S')
    expect(view.container.innerHTML).not.toMatch(/google|gstatic|duckduckgo/)
  })
})
