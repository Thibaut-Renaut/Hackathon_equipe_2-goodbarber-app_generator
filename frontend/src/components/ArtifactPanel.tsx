import type { ReactNode } from 'react'
import { ARTIFACT_LABELS, type ArtifactKind, type ArtifactTypes } from '../api/artifacts'
import { useArtifact } from '../api/hooks'
import { ResourceView } from './ResourceView'
import { Card, CardBody, CardHeader } from './ui/Card'

/** Carte « artefact » d'une page squelette : charge l'artefact et délègue le rendu du résumé. */
export function ArtifactPanel<K extends ArtifactKind>({
  kind,
  children,
}: {
  kind: K
  children: (data: ArtifactTypes[K]) => ReactNode
}) {
  const resource = useArtifact(kind)
  return (
    <Card>
      <CardHeader title={ARTIFACT_LABELS[kind]} description={<span className="font-mono text-2xs">{kind}</span>} />
      <CardBody>
        <ResourceView resource={resource}>{children}</ResourceView>
      </CardBody>
    </Card>
  )
}

/** Paire libellé / valeur pour les résumés. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-2xs font-medium tracking-wide text-ink-faint uppercase">{label}</dt>
      <dd className="text-base text-ink">{children}</dd>
    </div>
  )
}

/** Mention « écran à venir » commune aux squelettes P10A. */
export function UpcomingNote({ children }: { children: ReactNode }) {
  return <p className="mt-6 max-w-3xl border-l-2 border-line-strong pl-4 text-sm text-ink-muted">{children}</p>
}
