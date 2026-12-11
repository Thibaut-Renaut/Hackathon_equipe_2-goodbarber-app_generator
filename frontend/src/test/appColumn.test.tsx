import { fireEvent, screen, within } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { AppColumn } from '../components/studio/AppColumn'
import { deriveRunState } from '../features/run/derive'
import { fixtures } from '../fixtures'
import { DEMO_RUN_SCENARIO } from '../fixtures/scenarios/demoRun'
import type { WorkflowEvent } from '../types/generated'
import { renderApp, renderWithProviders, preload } from './render'
import { setViewportWidth } from './setup'

// pages et téléphone chargés à la demande : importés avant les tests (voir preload dans render.tsx)
beforeAll(preload.studio)

const PREVIEW_INDEX = DEMO_RUN_SCENARIO.findIndex((event) => event.type === 'preview_updated')
const BLUEPRINT_INDEX = DEMO_RUN_SCENARIO.findIndex((event) => event.artifact_ref === 'app_blueprint:v1')

function renderColumn(events: WorkflowEvent[], options: { source?: 'api' | 'fixtures'; path?: string } = {}) {
  const run = deriveRunState(events)
  return renderWithProviders(<AppColumn events={events} latestArtifacts={run.latestArtifacts} />, options)
}

describe('AppColumn', () => {
  it('avant le blueprint : état vide explicite', () => {
    renderColumn(DEMO_RUN_SCENARIO.slice(0, BLUEPRINT_INDEX))
    expect(screen.getByText('L’app n’est pas encore conçue')).toBeInTheDocument()
  })

  it('en-tête : archétype, pitch, statut et version ; journal des décisions dans le panneau', async () => {
    renderColumn(DEMO_RUN_SCENARIO.slice(0, BLUEPRINT_INDEX + 1))
    expect(await screen.findByText('discovery_and_booking')).toBeInTheDocument()
    expect(screen.getByText(/Un hôtel se choisit puis se vit/)).toBeInTheDocument()
    expect(screen.getByText('blueprint brouillon')).toBeInTheDocument()
    expect(screen.getByText('v1')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Journal des décisions (1)' }))
    const dialog = screen.getByRole('dialog', { name: 'Journal des décisions' })
    expect(within(dialog).getByText('Pas de rubrique Actualités')).toBeInTheDocument()
    expect(within(dialog).getByText('Générer des actualités (refusé : invention de faits)')).toBeInTheDocument()
    expect(within(dialog).getByText('Décidé par : agent')).toBeInTheDocument()
  })

  it('onglet « App GoodBarber » désactivé avant preview_updated, actif après (sans bascule forcée)', async () => {
    const { unmount } = renderColumn(DEMO_RUN_SCENARIO.slice(0, PREVIEW_INDEX))
    const disabled = await screen.findByRole('tab', { name: 'App GoodBarber (après synchronisation)' })
    expect(disabled).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(disabled)
    expect(screen.getByRole('tab', { name: 'Aperçu conçu' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByText('La prévisualisation GoodBarber est disponible.')).not.toBeInTheDocument()
    unmount()

    renderColumn(DEMO_RUN_SCENARIO.slice(0, PREVIEW_INDEX + 1))
    const enabled = await screen.findByRole('tab', { name: 'App GoodBarber' })
    expect(enabled).not.toHaveAttribute('aria-disabled')
    // proposition de bascule, l'aperçu conçu reste affiché
    expect(screen.getByRole('tab', { name: 'Aperçu conçu' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Voir l’app GoodBarber' }))
    expect(enabled).toHaveAttribute('aria-selected', 'true')
    const panel = screen.getByTestId('goodbarber-preview')
    // URL non intégrable : pas d'iframe, capture (absente des fixtures) + lien
    expect(panel.querySelector('iframe')).toBeNull()
    expect(within(panel).getByText('Aucune capture disponible')).toBeInTheDocument()
    const link = within(panel).getByRole('link', { name: /Ouvrir dans GoodBarber/ })
    expect(link).toHaveAttribute('href', 'https://preview.example/jardins-du-golfe')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(within(panel).getByRole('note')).toHaveTextContent('X-Frame-Options: DENY')
  })

  it('mode API : captures du plan servies par le backend, puis lien', async () => {
    const plan = { ...structuredClone(fixtures.goodbarberSyncPlan), version: 2, status: 'verified' as const, preview: { preview_url: 'https://mcp.goodbarber.dev/v2/mcp/preview/#t=secret', screenshot_paths: ['data/x/phone.png'], captured_at: '2026-12-10T09:06:14Z' } }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        const body: Record<string, unknown> = {
          '/api/projects/prj_demo/artifacts/app_blueprint/v1': fixtures.appBlueprint,
          '/api/projects/prj_demo/artifacts/goodbarber_sync_plan/v2': plan,
          '/api/projects/prj_demo/artifacts/content_package/v1': fixtures.contentPackage,
          '/api/projects/prj_demo/artifacts/brand_design/v1': fixtures.brandDesign,
        }
        return url in body ? new Response(JSON.stringify(body[url])) : new Response('{}', { status: 404 })
      }),
    )
    const events: WorkflowEvent[] = [
      ...DEMO_RUN_SCENARIO.slice(0, BLUEPRINT_INDEX + 1).filter((event) => event.type !== 'artifact_created' || event.artifact_ref === 'app_blueprint:v1'),
      { ...DEMO_RUN_SCENARIO[PREVIEW_INDEX], seq: 999, artifact_ref: 'goodbarber_sync_plan:v2', data: {} },
    ]
    renderColumn(events, { source: 'api', path: '/studio?project=prj_demo&run=run_demo1' })
    fireEvent.click(await screen.findByRole('tab', { name: 'App GoodBarber' }))
    const shot = await screen.findByRole('img', { name: 'Capture de la prévisualisation GoodBarber, écran 1' })
    expect(shot).toHaveAttribute('src', '/api/projects/prj_demo/artifacts/goodbarber_sync_plan/v2/screenshots/0')
    expect(screen.getByRole('link', { name: /Ouvrir dans GoodBarber/ })).toHaveAttribute('href', 'https://mcp.goodbarber.dev/v2/mcp/preview/#t=secret')
    expect(screen.getAllByText('synchronisé et vérifié').length).toBeGreaterThan(0)
    // le lien (jeton) n'est jamais affiché en clair
    expect(screen.queryByText(/#t=secret/)).not.toBeInTheDocument()
  })
})

describe('Studio : colonne App pendant le rejeu', () => {
  it('instantané : téléphone, navigation, justification, onglet GoodBarber disponible', async () => {
    renderApp('/studio?replay=instant')
    const frame = await screen.findByRole('region', { name: 'Aperçu conçu de l’app « Jardins du Golfe »' })
    expect(within(frame).getByRole('heading', { name: /Face au golfe/ })).toBeInTheDocument()
    fireEvent.click(within(frame).getByRole('button', { name: 'Chambres' }))
    fireEvent.click(screen.getByRole('button', { name: 'Pourquoi cette rubrique ?' }))
    expect(screen.getByRole('dialog', { name: 'Pourquoi « Chambres » ?' })).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.getByRole('tab', { name: 'App GoodBarber' })).not.toHaveAttribute('aria-disabled')
    expect(screen.getByText('La prévisualisation GoodBarber est disponible.')).toBeInTheDocument()
  })

  it('tablette : frise et coût repliés sur une ligne, dépliable', async () => {
    setViewportWidth(820)
    renderApp('/studio?replay=instant')
    const summary = await screen.findByRole('region', { name: 'Résumé de la génération' })
    expect(await within(summary).findByTestId('summary-step')).toHaveTextContent('génération terminée')
    expect(within(summary).getByText('6 min 30 s')).toBeInTheDocument()
    expect(within(summary).getByTestId('summary-cost')).toHaveTextContent('non calculé')
    expect(screen.queryByRole('list', { name: 'Étapes de la génération' })).not.toBeInTheDocument()
    const toggle = within(summary).getByRole('button', { name: 'Détail de la génération' })
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('list', { name: 'Étapes de la génération' })).toBeInTheDocument()
  })
})
