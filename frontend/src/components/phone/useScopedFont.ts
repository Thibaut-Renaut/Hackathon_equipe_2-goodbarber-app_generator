import { useEffect, useState } from 'react'
import { endpoints } from '../../api/endpoints'
import { useDataSource } from '../../data/DataSourceContext'
import { useRunContext } from '../../data/runContext'
import type { InventoryAsset } from '../../features/blueprint/resolve'

/**
 * Essai A3 : charge le fichier d'une police du thème servi par le backend (`asset_type: font`), sous un nom
 * de famille propre au cadre (`bp-font-<asset_id>`) que seules les variables CSS du téléphone référencent :
 * aucune règle du Studio ne peut l'utiliser. Mode Exemples, pas d'asset, API FontFace absente ou échec de
 * chargement : null, repli silencieux sur la pile de secours (A1). Aucun appel à un service de polices externe.
 */
export function useScopedFont(asset: InventoryAsset | null): string | null {
  const { source } = useDataSource()
  const { projectId } = useRunContext()
  const [loaded, setLoaded] = useState<{ assetId: string; family: string } | null>(null)
  const assetId = asset?.asset_id ?? null

  useEffect(() => {
    if (source !== 'api' || !projectId || !assetId || typeof FontFace === 'undefined' || !document.fonts) return
    const family = `bp-font-${assetId.replace(/[^a-z0-9_-]/gi, '')}`
    const face = new FontFace(family, `url("${endpoints.asset(projectId, assetId)}")`)
    let cancelled = false
    face
      .load()
      .then((ready) => {
        if (cancelled) return
        document.fonts.add(ready)
        setLoaded({ assetId, family })
      })
      .catch(() => {
        // repli silencieux sur A1 (pile de secours)
      })
    return () => {
      cancelled = true
      document.fonts.delete(face)
    }
  }, [source, projectId, assetId])

  return loaded && loaded.assetId === assetId && source === 'api' ? loaded.family : null
}
