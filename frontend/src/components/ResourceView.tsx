import type { ReactNode } from 'react'
import type { ResourceResult } from '../api/hooks'
import { EmptyState } from './ui/EmptyState'
import { ErrorState } from './ui/ErrorState'
import { Skeleton } from './ui/Skeleton'

export interface ResourceViewProps<T> {
  resource: ResourceResult<T>
  /** Rendu quand la donnée est chargée et non vide. */
  children: (data: T) => ReactNode
  /** La donnée chargée est-elle « vide » (ex. liste sans élément) ? */
  isEmpty?: (data: T) => boolean
  emptyTitle?: string
  emptyDescription?: ReactNode
  skeletonLines?: number
}

const MISSING_CONTEXT = {
  project: { title: 'Aucun projet sélectionné', param: '?project=prj_…' },
  run: { title: 'Aucune génération sélectionnée', param: '?run=run_…' },
}

/** États standard d'une ressource : chargement (squelette), contexte manquant, erreur, vide, données. */
export function ResourceView<T>({
  resource,
  children,
  isEmpty,
  emptyTitle = 'Rien à afficher pour l’instant',
  emptyDescription,
  skeletonLines = 4,
}: ResourceViewProps<T>) {
  if (resource.missingContext) {
    const missing = MISSING_CONTEXT[resource.missingContext]
    return (
      <EmptyState
        title={missing.title}
        description={
          <>
            En mode API, indiquez-le dans l'adresse (<code className="font-mono whitespace-nowrap">{missing.param}</code>) ou repassez sur
            « Exemples ».
          </>
        }
      />
    )
  }
  if (resource.isPending) return <Skeleton lines={skeletonLines} />
  if (resource.isError) return <ErrorState error={resource.error} onRetry={() => void resource.refetch()} />
  if (isEmpty?.(resource.data)) return <EmptyState title={emptyTitle} description={emptyDescription} />
  return <>{children(resource.data)}</>
}
