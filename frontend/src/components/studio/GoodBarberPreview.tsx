import { ArrowSquareOutIcon, CameraIcon, InfoIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { endpoints } from '../../api/endpoints'
import { useDataSource } from '../../data/DataSourceContext'
import { useRunContext } from '../../data/runContext'
import type { PreviewState } from '../../features/blueprint/preview'
import { formatClock } from '../../features/run/format'
import { Badge } from '../ui/Badge'
import { EmptyState } from '../ui/EmptyState'
import { SYNC_STATUS_LABELS } from '../../features/run/labels'

export interface GoodBarberPreviewProps {
  preview: PreviewState
  /** Version du plan de synchronisation qui porte les captures (route des captures). */
  syncPlanVersion: number | null
}

/**
 * Prévisualisation GoodBarber réelle (choix C1) : la page d'aperçu GoodBarber interdit l'intégration
 * (X-Frame-Options: DENY, frame-ancestors 'none', docs/GOODBARBER_FINDINGS.md) ; le Studio affiche donc la
 * dernière capture et un lien qui ouvre l'aperçu dans un nouvel onglet. Pas d'iframe, pas de proxy.
 * Le lien contient un jeton valable 1 h : il n'est ni affiché en clair, ni journalisé.
 */
export function GoodBarberPreview({ preview, syncPlanVersion }: GoodBarberPreviewProps) {
  const { source } = useDataSource()
  const { projectId } = useRunContext()
  const canLoad = source === 'api' && projectId !== null && syncPlanVersion !== null
  const shots = canLoad ? Array.from({ length: preview.screenshotCount }, (_, index) => endpoints.syncPlanScreenshot(projectId!, syncPlanVersion!, index)) : []

  return (
    <div className="flex flex-col gap-4" data-testid="goodbarber-preview">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium text-ink">Brouillon de l’app dans GoodBarber</span>
        {preview.syncStatus && <Badge>{SYNC_STATUS_LABELS[preview.syncStatus]}</Badge>}
        {preview.updatedAt && <span className="text-2xs text-ink-muted">actualisée à {formatClock(preview.updatedAt)}</span>}
      </div>

      {shots.length > 0 ? (
        <div className="flex flex-col gap-2">
          {shots.map((src, index) => (
            <Screenshot key={src} src={src} index={index} />
          ))}
          {preview.capturedAt && <p className="text-2xs text-ink-muted">Capture du {new Date(preview.capturedAt).toLocaleString('fr-FR')}</p>}
        </div>
      ) : (
        <EmptyState
          icon={<CameraIcon />}
          title="Aucune capture disponible"
          description={
            source === 'fixtures'
              ? 'Les données d’exemple ne contiennent pas de capture de la prévisualisation.'
              : 'Le backend capture la prévisualisation après chaque synchronisation ; la dernière capture s’affichera ici.'
          }
        />
      )}

      {preview.url ? (
        <a
          href={preview.url}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
          className="inline-flex h-10 items-center justify-center gap-2 self-start rounded-md border border-accent-strong bg-accent px-4 font-medium text-white hover:bg-accent-strong"
        >
          <ArrowSquareOutIcon aria-hidden="true" size={18} weight="bold" />
          Ouvrir dans GoodBarber
          <span className="sr-only"> (nouvel onglet)</span>
        </a>
      ) : (
        <p className="text-sm text-ink-muted">
          {preview.urlRejected ? 'Le lien reçu n’est pas une adresse https : il n’est pas proposé.' : 'Aucun lien de prévisualisation transmis pour ce run.'}
        </p>
      )}

      <p role="note" className="flex items-start gap-2 border-l-2 border-line-strong pl-3 text-2xs text-ink-muted">
        <InfoIcon aria-hidden="true" size={14} className="mt-px shrink-0" />
        <span>
          GoodBarber interdit l’affichage de sa prévisualisation à l’intérieur d’une autre page (en-têtes <span className="font-mono">X-Frame-Options: DENY</span> et{' '}
          <span className="font-mono">frame-ancestors 'none'</span>). Le Studio montre donc la dernière capture et ouvre l’app dans un nouvel onglet. Le lien de
          prévisualisation est temporaire (valable 1 h) : après expiration, relancer une capture depuis le backend.
        </span>
      </p>
    </div>
  )
}

function Screenshot({ src, index }: { src: string; index: number }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return <p className="rounded-md border border-dashed border-line-strong px-4 py-3 text-sm text-ink-muted">Capture n° {index + 1} non servie par le backend.</p>
  }
  return (
    <img
      src={src}
      alt={`Capture de la prévisualisation GoodBarber, écran ${index + 1}`}
      onError={() => setFailed(true)}
      className="mx-auto w-full max-w-[340px] rounded-lg border border-line shadow-card"
    />
  )
}
