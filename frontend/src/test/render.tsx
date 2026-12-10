import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom'
import { routes } from '../app/routes'
import { DataSourceProvider, type DataSource } from '../data/DataSourceContext'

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
