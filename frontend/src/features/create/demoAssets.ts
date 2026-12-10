/**
 * Images des assets en dehors du Studio (P10G, /generate seulement).
 * - Mode API : la route d'assets du backend (choix B1 : jamais l'adresse d'origine).
 * - Mode Exemples : pas de route ; images de démonstration locales pour les assets de la fixture
 *   (frontend/public/gb-demo/, sources et licences dans son README). Asset sans image de démonstration : null.
 */
import { endpoints } from '../../api/endpoints'
import type { DataSource } from '../../data/DataSourceContext'

/** Asset de la fixture (asset_inventory) → image de démonstration. */
export const DEMO_ASSET_IMAGES: Readonly<Record<string, string>> = {
  asset_logo: '/gb-demo/logo.webp',
  asset_hero: '/gb-demo/hero.webp',
  // scénario « photos » (data/demo-photos)
  asset_beach: '/gb-demo/beach.webp',
  asset_oldtown: '/gb-demo/oldtown.webp',
  asset_harbour: '/gb-demo/harbour.webp',
  asset_gulf: '/gb-demo/gulf.webp',
}

export function clientAssetSrc(source: DataSource, projectId: string | null, assetId: string): string | null {
  if (source === 'api') return projectId ? endpoints.asset(projectId, assetId) : null
  return DEMO_ASSET_IMAGES[assetId] ?? null
}
