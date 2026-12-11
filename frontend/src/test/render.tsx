import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { vi } from 'vitest'
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom'
import { routes } from '../app/routes'
import { DataSourceProvider, type DataSource } from '../data/DataSourceContext'
import { installTestGlobals } from './setup'

/** Rend l'application complète sur une route donnée, avec un QueryClient neuf. */
export function renderApp(path: string, options: { source?: DataSource } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <DataSourceProvider initial={options.source ?? 'fixtures'}>
        <RouterProvider router={router} />
      </DataSourceProvider>
    </QueryClientProvider>,
  )
  return { ...utils, router, queryClient }
}

/** Rend un composant isolé avec les fournisseurs de l'app (requêtes, source de données, routeur). */
export function renderWithProviders(ui: ReactNode, options: { source?: DataSource; path?: string } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <DataSourceProvider initial={options.source ?? 'fixtures'}>
        <MemoryRouter initialEntries={[options.path ?? '/']}>{ui}</MemoryRouter>
      </DataSourceProvider>
    </QueryClientProvider>,
  )
  return { ...utils, queryClient }
}

/*
 * Chauffe avant les tests d'un fichier (beforeAll). Le premier rendu d'une page lourde coûte une fois pour toutes :
 * import à froid des modules chargés à la demande (React.lazy : pages, BlueprintPhone), puis première exécution de
 * tout l'arbre (≈ 0,8 s pour le Studio, contre ≈ 0,1 s ensuite). Payé dans un test, ce coût tombe dans la fenêtre
 * d'attente d'un findBy (1 s) et le fait échouer au hasard quand la suite tourne en parallèle. Le rendu de chauffe
 * ne change rien au comportement testé : chaque test garde son QueryClient, son routeur et ses globales neufs.
 */
async function warmUp(path: string, ready: () => unknown) {
  installTestGlobals()
  const view = renderApp(path)
  try {
    // une seule fois par fichier, hors des tests : pas de fenêtre d'attente serrée ici
    await waitFor(ready, { timeout: 15_000 })
  } finally {
    view.unmount()
    vi.unstubAllGlobals()
  }
}

export const preload = {
  studio: async () => {
    await Promise.all([import('../pages/Studio'), import('../components/phone/BlueprintPhone')])
    await warmUp('/studio?replay=instant', () => screen.getByRole('region', { name: /^Aperçu conçu de l’app/ }))
  },
  // pas de rendu de chauffe ici : motion garde en cache, pour tout le fichier, la préférence « mouvement réduit »
  // lue au premier rendu animé ; les tests de /generate qui la simulent doivent être les premiers à la lire.
  // Premier rendu de la scène ≈ 0,35 s : l'import préalable suffit.
  generate: () => Promise.all([import('../pages/Generate'), import('../components/phone/BlueprintPhone')]),
  create: () => import('../pages/CreateTemplates'),
}
