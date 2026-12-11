import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { loadRecordedRun } from '../data/recordedRun'
import { reviewItems, syncCounts } from '../features/create/finalSummary'
import { renderApp } from './render'
import type { GoodbarberSyncPlan } from '../types/generated'

const recorded = '/generate?examples=corsica-ferries-final'

describe('récapitulatif des générations enregistrées', () => {
  it.each(['replay=instant', 'view=final'])('ouvre le véritable run sans backend (%s)', async query => {
    renderApp(recorded + '&' + query, { source: 'api' })
    const panel = await screen.findByRole('region', { name: 'App readiness' })
    const view = within(panel)
    expect(await view.findByTestId('readiness-score')).toHaveTextContent('93.5/100')
    expect(view.getByText('Not calculated yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open my app in GoodBarber' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Looks good' })).not.toBeInTheDocument()
    expect(screen.getByText('Preview link not included in this recorded run.')).toBeVisible()
    const detail = view.getByText('Readiness by area')
    expect(detail.parentElement).not.toHaveAttribute('open')
    fireEvent.click(detail)
    expect(view.getByText('92.9/100')).toBeVisible()
    expect(view.getByText(/Toutes les rubriques sont accessibles/)).toBeVisible()
    fireEvent.click(view.getByText('Accessibility details'))
    expect(view.getByText('12.87:1 · AA pass')).toBeVisible()
    expect(view.getByText(/Contrastes AA respectés/)).toBeVisible()
    expect(view.getByText('partiellement conforme').parentElement).toHaveTextContent('Website declaration (www.corsica-ferries.fr)')

    const review = within(await screen.findByRole('region', { name: 'To review' }))
    const groups = review.getAllByRole('region')
    expect(groups.map(group => group.getAttribute('data-group'))).toEqual(['blocking', 'information', 'suggestions'])
    expect(review.getAllByRole('listitem')).toHaveLength(6)
    for (const toggle of review.getAllByRole('button')) fireEvent.click(toggle)
    expect(review.getByText(/Alimenter ou retirer les rubriques/)).toHaveTextContent('Accueil')
    expect(review.getByText(/passer le bloc « Photos »/)).toBeVisible()
    const rows = review.getAllByRole('listitem').map(row => row.textContent!)
    expect(rows.filter(text => /horaires d['’]ouverture/i.test(text))).toHaveLength(1)
    expect(rows.filter(text => /(?:liens?|url).*réservation|lien[s]? profond/i.test(text))).toHaveLength(1)
    expect(rows.filter(text => /informations de contact|fiche de contact|moyens de contact|téléphone.*e-mail/i.test(text))).toHaveLength(1)
    expect(rows.join(' ')).not.toMatch(/generated.proposal|targeted.search|ask.user/i)
    // Sharing a booking or photo keyword does not make an integration or editorial task a duplicate.
    expect(rows.some(text => text.includes('Quels systèmes doivent être intégrés'))).toBe(true)
    expect(rows.some(text => text.includes('collection suffisante de photos'))).toBe(true)

    const run = within(screen.getByRole('region', { name: 'Run summary' }))
    expect(run.getByText(/12 qualified sources/)).toHaveTextContent('12 qualified sources · 1,047 facts · 6 sections created · 47 operations · 16 min 48 s')
    fireEvent.click(run.getByText('Run details'))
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
    expect(view.getAllByText('Not calculated yet')).toHaveLength(2)
    expect(screen.queryByRole('region', { name: 'To review' })).toBeNull()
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
