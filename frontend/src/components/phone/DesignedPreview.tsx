import { lazy, Suspense, type ReactNode } from 'react'
import { useArtifactRef } from '../../api/hooks'
import type { InventoryAsset } from '../../features/blueprint/resolve'
import type { AppBlueprint, AssetInventory, BrandDesign, ContentPackage, SourceRegistry } from '../../types/generated'
import { Skeleton } from '../ui/Skeleton'

/** Le téléphone (et ses rendus) est un chunk séparé, chargé quand le blueprint existe. */
const BlueprintPhone = lazy(() => import('./BlueprintPhone'))

export interface DesignedPreviewProps {
  blueprint: AppBlueprint
  /** Référence annoncée du blueprint (`app_blueprint:vN`) : un nouveau blueprint remonte le téléphone. */
  blueprintRef: string
  latestArtifacts: Record<string, string>
  /** Voir BlueprintPhone : `studio` (colonne App) ou `bare` (parcours client). */
  variant?: 'studio' | 'bare'
  /** Affiché pendant le chargement (par défaut : squelette du Studio). */
  fallback?: ReactNode
  /** Adresse des images (par défaut : route d'assets en mode API, aucune image en mode Exemples). /generate (P10G) : images de démonstration en mode Exemples. */
  imageSrc?: (asset: InventoryAsset) => string | null
}

/** Lit les artefacts nécessaires au téléphone (versions exactes), puis le charge à la demande. */
export function DesignedPreview({ blueprint, blueprintRef, latestArtifacts, variant = 'studio', fallback, imageSrc }: DesignedPreviewProps) {
  // versions exactes : entrée déclarée du blueprint (contenus, charte), sinon dernière annoncée (assets, sources)
  const content = useArtifactRef<ContentPackage>(blueprint.inputs.content_package_ref)
  const brand = useArtifactRef<BrandDesign>(blueprint.theme.brand_design_ref)
  const assets = useArtifactRef<AssetInventory>(latestArtifacts.asset_inventory ?? null)
  const sources = useArtifactRef<SourceRegistry>(latestArtifacts.source_registry ?? null)
  const loading = fallback ?? <Skeleton lines={8} label="Chargement de l’aperçu…" />

  if ([content, brand, assets, sources].some((resource) => resource.isLoading)) return loading

  return (
    <Suspense fallback={loading}>
      <BlueprintPhone
        key={blueprintRef}
        variant={variant}
        blueprint={blueprint}
        contentPackage={content.data ?? null}
        assetInventory={assets.data ?? null}
        brandDesign={brand.data ?? null}
        sourceRegistry={sources.data ?? null}
        imageSrc={imageSrc}
      />
    </Suspense>
  )
}
