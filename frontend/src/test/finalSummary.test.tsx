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
    expect(await view.findByText(/1 rubrique\(s\) sans contenu ni source/)).toHaveTextContent('Accueil')
    const detail = view.getByText('Score details')
    expect(detail.parentElement).not.toHaveAttribute('open')
    fireEvent.click(detail)
    expect(view.getByText('92.9/100')).toBeVisible()
    expect(view.getByText('12.87:1 · AA pass')).toBeVisible()
    fireEvent.click(view.getByText(/^Show \d+ more$/))
    expect(view.getByText(/passer le bloc « Photos »/)).toBeVisible()
    expect(view.getAllByRole('img', { name: 'Origin: generated proposal' })).toHaveLength(6)
    fireEvent.click(view.getByText('Run details'))
    for (const [label, value] of [['Qualified sources','12'], ['Facts','1,047'], ['Sections created and verified','6'], ['Sections designed','7'], ['Operations verified','47'], ['Operations failed','0'], ['Elapsed time','16 min 48 s'], ['Total cost','Not available'], ['Preview captures','2']]) {
      expect(view.getByText(label).nextElementSibling).toHaveTextContent(value)
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('inspecte les champs absents sans transformer le run interrompu en succès', async () => {
    renderApp('/generate?examples=corsica-ferries-incomplete&view=final')
    expect(await screen.findByRole('heading', { name: 'Partial run summary' })).toBeVisible()
    const view = within(await screen.findByRole('region', { name: 'App readiness' }))
    expect(view.getAllByText('Not calculated yet')).toHaveLength(2)
    expect(view.queryByText('To review')).toBeNull()
    expect(view.queryByText('Total cost')).toBeNull()
    fireEvent.click(view.getByText('Run details'))
    expect(await view.findByText('63')).toBeVisible()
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
