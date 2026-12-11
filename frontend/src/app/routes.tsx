import type { RouteObject } from 'react-router-dom'
import { AppShell } from './AppShell'
import { ClientPage } from './ClientPage'
import { RedirectToStudio } from './RedirectToStudio'
import { DOCUMENT_TITLES } from './useDocumentTitle'
import {
  BrandPage,
  BusinessDnaPage,
  CreateTemplatesPage,
  GeneratePage,
  NewProjectPage,
  NotFoundPage,
  ReportPage,
  ReviewSyncPage,
  StudioPage,
  UiShowcasePage,
} from './lazyPages'

/** Anciennes adresses du Studio (avant P10D) → /studio/…, en gardant `?project=&run=…`. */
const LEGACY_STUDIO_PATHS = ['nouveau', 'business-dna', 'charte', 'review', 'rapport', '_ui'] as const

/** Routes de l'application (partagées entre le navigateur et les tests). */
export const routes: RouteObject[] = [
  // Parcours client (P10D) : pages GoodBarber, sans la navigation du Studio.
  { index: true, element: <ClientPage page={<CreateTemplatesPage />} title={DOCUMENT_TITLES.templates} /> },
  { path: 'generate', element: <ClientPage page={<GeneratePage />} title={DOCUMENT_TITLES.generate} /> },
  // Studio (vue « coulisses ») : /studio et ses écrans.
  {
    path: 'studio',
    element: <AppShell />,
    children: [
      { index: true, element: <StudioPage /> },
      { path: 'nouveau', element: <NewProjectPage /> },
      { path: 'business-dna', element: <BusinessDnaPage /> },
      { path: 'charte', element: <BrandPage /> },
      { path: 'review', element: <ReviewSyncPage /> },
      { path: 'rapport', element: <ReportPage /> },
      { path: '_ui', element: <UiShowcasePage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  ...LEGACY_STUDIO_PATHS.map((page) => ({ path: page, element: <RedirectToStudio page={page} /> })),
  { element: <AppShell />, children: [{ path: '*', element: <NotFoundPage /> }] },
]
