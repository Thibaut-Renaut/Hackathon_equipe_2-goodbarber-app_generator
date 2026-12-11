import { Suspense, type ReactNode } from 'react'
import { useDocumentTitle } from './useDocumentTitle'

/** Enveloppe des pages client (/ et /generate) : chargement à la demande, fond blanc pendant le chargement. */
export function ClientPage({ page, title }: { page: ReactNode; title: string }) {
  useDocumentTitle(title)
  return <Suspense fallback={<div style={{ minHeight: '100vh', background: '#fff' }} aria-busy="true" />}>{page}</Suspense>
}
