import { Suspense } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { Skeleton } from '../components/ui/Skeleton'
import { ApiStatus } from '../components/ApiStatus'
import { DataSourceSwitch } from '../components/DataSourceSwitch'
import { SampleDataBanner } from '../components/SampleDataBanner'
import { cn } from '../components/ui/cn'
import { useDataSource } from '../data/DataSourceContext'
import { NAV_ITEMS } from './navigation'
import { DOCUMENT_TITLES, useDocumentTitle } from './useDocumentTitle'

export function AppShell() {
  const { source, setSource } = useDataSource()
  const { pathname, search } = useLocation()
  useDocumentTitle(DOCUMENT_TITLES.studio)
  // /studio/_ui (revue visuelle) n'affiche aucune donnée métier : pas de bandeau « Données d'exemple ».
  const showSampleBanner = source === 'fixtures' && pathname !== '/studio/_ui'
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2"
      >
        Aller au contenu
      </a>
      <header className="border-b border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 py-3">
          <p className="font-display text-xl font-semibold tracking-tight text-ink">
            Générateur d’app GoodBarber <span className="font-normal text-ink-faint">· Studio</span>
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            {/* P10D : le Studio est la vue « coulisses » ; le client passe par / puis /generate */}
            <Link to="/generate" className="text-sm text-ink-muted underline underline-offset-2 hover:text-ink">
              Parcours client
            </Link>
            <DataSourceSwitch />
            <ApiStatus />
          </div>
        </div>
        <nav aria-label="Navigation principale" className="overflow-x-auto px-4">
          <ul className="flex gap-1">
            {NAV_ITEMS.map(({ path, label, icon: Icon }) => (
              <li key={path}>
                <NavLink
                  to={{ pathname: path, search }}
                  end={path === '/studio'}
                  className={({ isActive }) =>
                    cn(
                      '-mb-px flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors',
                      isActive ? 'border-accent text-ink' : 'border-transparent text-ink-muted hover:text-ink',
                    )
                  }
                >
                  <Icon aria-hidden="true" size={18} />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      {showSampleBanner && <SampleDataBanner onUseApi={() => setSource('api')} />}
      <main id="contenu" tabIndex={-1} className="flex-1 px-6 py-8 projector:px-10">
        {/* clé = chemin : le squelette s'affiche pendant le chargement du chunk de la page suivante */}
        <Suspense key={pathname} fallback={<Skeleton lines={6} label="Chargement de la page…" className="max-w-3xl" />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
