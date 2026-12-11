import { ArrowRightIcon, DeviceMobileIcon } from '@phosphor-icons/react'
import { useMemo, useState } from 'react'
import { useArtifactRef } from '../../api/hooks'
import { lastPreviewEvent, previewState } from '../../features/blueprint/preview'
import type { AppBlueprint, GoodbarberSyncPlan, WorkflowEvent } from '../../types/generated'
import { DesignedPreview } from '../phone/DesignedPreview'
import { ResourceView } from '../ResourceView'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Tabs } from '../ui/Tabs'
import { BlueprintSummary } from './BlueprintSummary'
import { GoodBarberPreview } from './GoodBarberPreview'

type AppTab = 'designed' | 'goodbarber'

export interface AppColumnProps {
  /** Événements reçus du run (pour `preview_updated`). */
  events: readonly WorkflowEvent[]
  /** Dernière référence de chaque artefact annoncé (`artifact_created`). */
  latestArtifacts: Record<string, string>
}

/**
 * Colonne « App » du Studio : « Aperçu conçu » (BlueprintPhone) et « App GoodBarber » (prévisualisation réelle).
 * L'onglet GoodBarber reste désactivé tant que le run n'a aucune information de prévisualisation ; quand elle
 * arrive, la colonne propose de basculer, sans bascule forcée pendant la lecture.
 */
export function AppColumn({ events, latestArtifacts }: AppColumnProps) {
  const [requested, setRequested] = useState<AppTab>('designed')
  const blueprint = useArtifactRef<AppBlueprint>(latestArtifacts.app_blueprint ?? null)

  const previewEvent = useMemo(() => lastPreviewEvent(events), [events])
  const syncPlanRef = previewEvent?.syncPlanRef ?? latestArtifacts.goodbarber_sync_plan ?? null
  const syncPlan = useArtifactRef<GoodbarberSyncPlan>(syncPlanRef)
  const preview = useMemo(() => previewState(previewEvent, syncPlan.data), [previewEvent, syncPlan.data])
  // un rejeu relancé fait disparaître l'aperçu : retour sur l'onglet conçu
  const tab: AppTab = requested === 'goodbarber' && !preview.available ? 'designed' : requested

  // mode API sans projet : état « contexte manquant » de ResourceView
  if (!latestArtifacts.app_blueprint && !blueprint.missingContext) {
    return (
      <EmptyState
        icon={<DeviceMobileIcon />}
        title="L’app n’est pas encore conçue"
        description="L’aperçu mobile s’affichera ici dès que le blueprint sera créé (étape app_architect)."
      />
    )
  }

  return (
    <ResourceView resource={blueprint} skeletonLines={6}>
      {(data) => (
        <div className="flex flex-col gap-4">
          <BlueprintSummary blueprint={data} syncStatus={syncPlan.data?.status ?? null} />
          {preview.available && tab === 'designed' && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-accent/30 bg-accent-soft px-3 py-2 text-sm">
              <span className="text-ink">La prévisualisation GoodBarber est disponible.</span>
              <Button size="sm" variant="primary" icon={<ArrowRightIcon size={14} weight="bold" />} onClick={() => setRequested('goodbarber')}>
                Voir l’app GoodBarber
              </Button>
            </div>
          )}
          <Tabs
            label="Aperçu de l’app"
            value={tab}
            onValueChange={(id) => setRequested(id as AppTab)}
            items={[
              {
                id: 'designed',
                label: 'Aperçu conçu',
                content: <DesignedPreview blueprint={data} blueprintRef={latestArtifacts.app_blueprint} latestArtifacts={latestArtifacts} />,
              },
              {
                id: 'goodbarber',
                label: preview.available ? 'App GoodBarber' : 'App GoodBarber (après synchronisation)',
                disabled: !preview.available,
                content: <GoodBarberPreview preview={preview} syncPlanVersion={syncPlan.parsed?.version ?? null} />,
              },
            ]}
          />
        </div>
      )}
    </ResourceView>
  )
}
