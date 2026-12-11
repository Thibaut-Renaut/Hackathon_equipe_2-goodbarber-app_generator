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
    const panel = await screen.findByRole('region', { name: 'App readiness' })
    const view = within(panel)
    expect(await view.findByTestId('readiness-score')).toHaveTextContent('93.5/100')
    expect(view.queryByText('Not calculated yet')).toBeNull()
    // accessibilité : les 3 contrôles de contraste, ratios visibles d'emblée, aucune note inventée
    expect(view.getByTestId('accessibility-result')).toHaveTextContent('3/3 contrast checks pass WCAG AA')
    expect(view.getByRole('list', { name: 'Contrast checks' }).textContent).toMatch(/12.87:1 · AA pass.*10.64:1 · AA pass.*10.64:1 · AA pass/)
    expect(panel.textContent).not.toMatch(/grade|\b[ABCD]\/|note/i)
    // sources retenues : 12 carrés (les 17 rejetées absentes), favicon du site lui-même, nouvel onglet
    const grid = within(view.getByRole('region', { name: 'Sources used' }))
    const tiles = grid.getAllByRole('link')
    expect(tiles).toHaveLength(12)
    expect(grid.queryByTestId('source-more')).toBeNull()
    const official = grid.getByRole('link', { name: 'corsica-ferries.fr · official website (opens in a new tab)' })
    expect(official).toHaveAttribute('href', 'https://www.corsica-ferries.fr/')
    expect(official).toHaveAttribute('target', '_blank')
    expect(official).toHaveAttribute('rel', 'noopener noreferrer')
    expect(official).toHaveAttribute('title', 'corsica-ferries.fr · official website')
    expect(official.querySelector('img')).toHaveAttribute('src', 'https://www.corsica-ferries.fr/favicon.ico')
    for (const tile of tiles) expect(tile.querySelector('img')!.getAttribute('src')).toMatch(/^https:\/\/[^/]+\/favicon\.ico$/)
    expect(screen.getByRole('button', { name: 'Open my app in GoodBarber' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Looks good' })).not.toBeInTheDocument()
    expect(screen.getByText('Preview link not included in this recorded run.')).toBeVisible()
    const detail = view.getByText('Readiness by area')
    expect(detail.parentElement).not.toHaveAttribute('open')
    fireEvent.click(detail)
    expect(view.getByText('92.9/100')).toBeVisible()
    expect(view.getByText(/Toutes les rubriques sont accessibles/)).toBeVisible()
    fireEvent.click(view.getByText('Accessibility details'))
    expect(view.getByText(/Contrastes AA respectés/)).toBeVisible()
    expect(view.getByText('partiellement conforme').parentElement).toHaveTextContent('Website declaration (www.corsica-ferries.fr)')

    // « Before you publish » : bloquants visibles, informations à fournir repliées, suggestions dans les détails du run
    const reviewRegion = await screen.findByRole('region', { name: 'Before you publish' })
    const review = within(reviewRegion)
    expect(review.getByRole('heading', { level: 2, name: 'Before you publish' })).toBeVisible()
    const blocking = within(review.getByRole('region', { name: 'Must fix before publishing' }))
    expect(blocking.getAllByRole('listitem')).toHaveLength(3)
    expect(blocking.getAllByRole('listitem')[0]).toBeVisible()
    const info = reviewRegion.querySelector('details[data-group="information"]')!
    expect(info).not.toHaveAttribute('open')
    expect(within(info as HTMLElement).getAllByRole('listitem')[0]).not.toBeVisible()
    expect(review.queryByText('Suggested improvements')).toBeNull()
    expect(reviewRegion.querySelector('[data-group="suggestions"]')).toBeNull()
    fireEvent.click(review.getByText('Information to provide'))
    expect(info).toHaveAttribute('open')
    for (const toggle of review.getAllByRole('button')) fireEvent.click(toggle)
    expect(review.getByText(/Alimenter ou retirer les rubriques/)).toHaveTextContent('Accueil')

    const run = within(screen.getByRole('region', { name: 'Run summary' }))
    expect(run.getByText(/12 qualified sources/)).toHaveTextContent('12 qualified sources · 1,047 facts · 6 sections created · 47 operations · 16 min 48 s')
    const suggestions = run.getByRole('region', { name: 'Suggested improvements' })
    expect(suggestions).not.toBeVisible()
    fireEvent.click(run.getByText('Run details'))
    expect(suggestions).toBeVisible()
    expect(within(suggestions).getByText(/passer le bloc « Photos »/)).toBeVisible()
    // regroupement des doublons conservé, sur l'ensemble des trois groupes
    const rows = [...review.getAllByRole('listitem'), ...within(suggestions).getAllByRole('listitem')].map(row => row.textContent!)
    expect(rows.filter(text => /horaires d['’]ouverture/i.test(text))).toHaveLength(1)
    expect(rows.filter(text => /(?:liens?|url).*réservation|lien[s]? profond/i.test(text))).toHaveLength(1)
    expect(rows.filter(text => /informations de contact|fiche de contact|moyens de contact|téléphone.*e-mail/i.test(text))).toHaveLength(1)
    expect(rows.join(' ')).not.toMatch(/generated.proposal|targeted.search|ask.user/i)
    // Sharing a booking or photo keyword does not make an integration or editorial task a duplicate.
    expect(rows.some(text => text.includes('Quels systèmes doivent être intégrés'))).toBe(true)
    expect(rows.some(text => text.includes('collection suffisante de photos'))).toBe(true)
    for (const [label, value] of [['Sections designed','7'], ['Operations verified','47'], ['Operations failed','0'], ['AI cost','$0.18'], ['Preview captures','2']]) {
      expect(run.getByText(label).nextElementSibling).toHaveTextContent(value)
    }
    expect(run.queryByText('Total cost')).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('inspecte les champs absents sans transformer le run interrompu en succès', async () => {
    renderApp('/generate?examples=corsica-ferries-incomplete&view=final')
    expect(await screen.findByRole('heading', { name: 'Partial run summary' })).toBeVisible()
    const view = within(await screen.findByRole('region', { name: 'App readiness' }))
    expect(view.getAllByText('Not calculated yet')).toHaveLength(1)
    // contrastes mesurés avant l'interruption : affichés ; aucune source détaillée : pas de grille
    expect(view.getByTestId('accessibility-result')).toHaveTextContent('3/3 contrast checks pass WCAG AA')
    expect(view.queryByTestId('source-grid')).toBeNull()
    expect(screen.queryByRole('region', { name: 'Before you publish' })).toBeNull()
    expect(screen.queryByText('Total cost')).toBeNull()
    expect(await screen.findByText('9 qualified sources · 63 facts')).toBeVisible()
    expect(screen.queryByText('Your app is ready')).toBeNull()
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
    expect(reviewItems({ plan }).map(item => item.text)).toEqual(expect.arrayContaining([expect.stringContaining('failed'), expect.stringContaining('skipped')]))
  })
})

describe('accessibilité et sources du récapitulatif', () => {
  it('résume les contrôles de contraste, signale un échec, sinon « Not calculated yet »', () => {
    const pass = { passes_aa: true }, fail = { passes_aa: false }
    expect(contrastSummary([pass, pass, pass])).toEqual({ text: '3/3 contrast checks pass WCAG AA', failed: false })
    expect(contrastSummary([pass, fail, pass])).toEqual({ text: '2/3 contrast checks pass WCAG AA', failed: true })
    expect(contrastSummary([pass, pass, pass], { status: 'failed' }).failed).toBe(true)
    expect(contrastSummary([], { status: 'passed' })).toEqual({ text: 'Contrast check passes WCAG AA', failed: false })
    expect(contrastSummary([], { status: 'failed' })).toEqual({ text: 'Contrast check fails WCAG AA', failed: true })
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
    expect(view.getByText('3 more sources')).toBeInTheDocument()
    expect(view.getAllByRole('link')).toHaveLength(MAX_SOURCE_TILES - 2)
    expect(view.getByRole('img', { name: 'site0.example · press' })).toHaveTextContent('S')
    const icon = view.getByRole('link', { name: /site1\.example/ }).querySelector('img')!
    fireEvent.error(icon)
    expect(view.getByRole('link', { name: /site1\.example/ })).toHaveTextContent('S')
    expect(view.container.innerHTML).not.toMatch(/google|gstatic|duckduckgo/)
  })
})
