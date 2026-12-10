import { lazy } from 'react'

/*
 * Chaque page est un chunk séparé (React.lazy) : le Studio ne charge que l'écran affiché.
 * AppShell enveloppe l'<Outlet> dans un <Suspense> (squelette pendant le chargement).
 * src/test/bundle.test.ts vérifie que chaque fichier de src/pages est importé ainsi.
 */
export const NewProjectPage = lazy(() => import('../pages/NewProject'))
export const StudioPage = lazy(() => import('../pages/Studio'))
export const BusinessDnaPage = lazy(() => import('../pages/BusinessDna'))
export const BrandPage = lazy(() => import('../pages/Brand'))
export const ReviewSyncPage = lazy(() => import('../pages/ReviewSync'))
export const ReportPage = lazy(() => import('../pages/Report'))
export const UiShowcasePage = lazy(() => import('../pages/UiShowcase'))
export const NotFoundPage = lazy(() => import('../pages/NotFound'))
// Parcours client (P10D)
export const CreateTemplatesPage = lazy(() => import('../pages/CreateTemplates'))
export const GeneratePage = lazy(() => import('../pages/Generate'))
