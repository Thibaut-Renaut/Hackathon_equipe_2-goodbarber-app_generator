import { Navigate, type RouteObject } from 'react-router-dom'
import { AppShell } from './AppShell'
import { BrandPage, BusinessDnaPage, NewProjectPage, NotFoundPage, ReportPage, ReviewSyncPage, StudioPage, UiShowcasePage } from './lazyPages'

/** Routes de l'application (partagées entre le navigateur et les tests). */
export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      { index: true, element: <Navigate to="/studio" replace /> },
      { path: 'nouveau', element: <NewProjectPage /> },
      { path: 'studio', element: <StudioPage /> },
      { path: 'business-dna', element: <BusinessDnaPage /> },
      { path: 'charte', element: <BrandPage /> },
      { path: 'review', element: <ReviewSyncPage /> },
      { path: 'rapport', element: <ReportPage /> },
      { path: '_ui', element: <UiShowcasePage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]
