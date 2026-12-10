import { Navigate, type RouteObject } from 'react-router-dom'
import BrandPage from '../pages/Brand'
import BusinessDnaPage from '../pages/BusinessDna'
import NewProjectPage from '../pages/NewProject'
import NotFoundPage from '../pages/NotFound'
import ReportPage from '../pages/Report'
import ReviewSyncPage from '../pages/ReviewSync'
import StudioPage from '../pages/Studio'
import UiShowcasePage from '../pages/UiShowcase'
import { AppShell } from './AppShell'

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
