import { ArrowRightIcon, DeviceMobileIcon } from '@phosphor-icons/react'
import { lazy, Suspense, useMemo, useState } from 'react'
import { useArtifactRef } from '../../api/hooks'
import { lastPreviewEvent, previewState } from '../../features/blueprint/preview'
import type { AppBlueprint, AssetInventory, BrandDesign, ContentPackage, GoodbarberSyncPlan, SourceRegistry, WorkflowEvent } from '../../types/generated'
import { ResourceView } from '../ResourceView'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Skeleton } from '../ui/Skeleton'
import { Tabs } from '../ui/Tabs'
import { BlueprintSummary } from './BlueprintSummary'
import { GoodBarberPreview } from './GoodBarberPreview'

/** Le téléphone (et ses rendus) est un chunk séparé, chargé quand le blueprint existe. */
const BlueprintPhone = lazy(() => import('../phone/BlueprintPhone'))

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

/** Lit les artefacts nécessaires au téléphone, puis le charge à la demande. */
function DesignedPreview({ blueprint, blueprintRef, latestArtifacts }: { blueprint: AppBlueprint; blueprintRef: string; latestArtifacts: Record<string, string> }) {
  // versions exactes : entrée déclarée du blueprint (contenus, charte), sinon dernière annoncée (assets, sources)
  const content = useArtifactRef<ContentPackage>(blueprint.inputs.content_package_ref)
  const brand = useArtifactRef<BrandDesign>(blueprint.theme.brand_design_ref)
  const assets = useArtifactRef<AssetInventory>(latestArtifacts.asset_inventory ?? null)
  const sources = useArtifactRef<SourceRegistry>(latestArtifacts.source_registry ?? null)

  if ([content, brand, assets, sources].some((resource) => resource.isLoading)) return <Skeleton lines={8} label="Chargement de l’aperçu…" />

  return (
    <Suspense fallback={<Skeleton lines={8} label="Chargement de l’aperçu…" />}>
      <BlueprintPhone
        key={blueprintRef}
        blueprint={blueprint}
        contentPackage={content.data ?? null}
        assetInventory={assets.data ?? null}
        brandDesign={brand.data ?? null}
        sourceRegistry={sources.data ?? null}
      />
    </Suspense>
  )
}
