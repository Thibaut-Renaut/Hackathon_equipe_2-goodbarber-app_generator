import { Navigate, useLocation } from 'react-router-dom'

/** Ancienne adresse d'un écran du Studio (avant P10D) → /studio/<page>, en gardant `?project=&run=…` et l'ancre. */
export function RedirectToStudio({ page }: { page: string }) {
  const { search, hash } = useLocation()
  return <Navigate to={{ pathname: `/studio/${page}`, search, hash }} replace />
}
