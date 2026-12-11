import { Suspense, type ReactNode } from 'react'

/** Enveloppe des pages client (/ et /generate) : chargement à la demande, fond blanc pendant le chargement. */
export function ClientPage({ page }: { page: ReactNode }) {
  return <Suspense fallback={<div style={{ minHeight: '100vh', background: '#fff' }} aria-busy="true" />}>{page}</Suspense>
}
