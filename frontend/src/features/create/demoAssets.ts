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
  // génération enregistrée Corsica Ferries (data/corsica-ferries-final.json) : images du site corsica-ferries.fr,
  // retrouvées par leur texte alternatif (voir public/gb-demo/README.md)
  asset_01M9HMSJM4WJ4FNHWTD5TYXCXN: '/gb-demo/ferries/logo.webp',
  asset_01M9HMSJM67HAA1MF1KHJB7A3H: '/gb-demo/ferries/corse.webp',
  asset_01M9HMSJM67HAA1MF1KHJB7A3J: '/gb-demo/ferries/sardaigne.webp',
  asset_01M9HMSJM67HAA1MF1KHJB7A3K: '/gb-demo/ferries/baleares.webp',
  asset_01M9HMSJXTS9YSYBFGXJJDEWNQ: '/gb-demo/ferries/cap-corse.webp',
  asset_01M9HMSJXTS9YSYBFGXJJDEWNR: '/gb-demo/ferries/lac-nino.webp',
  asset_01M9HMSJXTS9YSYBFGXJJDEWNW: '/gb-demo/ferries/bonifacio.webp',
  asset_01M9HMSJXTS9YSYBFGXJJDEWNY: '/gb-demo/ferries/piana.webp',
  asset_01M9HMSKCVMQXDGQDY756NW46H: '/gb-demo/ferries/majorque-mer.webp',
  asset_01M9HMSKCVMQXDGQDY756NW46J: '/gb-demo/ferries/formentor.webp',
  asset_01M9HMSKCVMQXDGQDY756NW46K: '/gb-demo/ferries/binibeca.webp',
  asset_01M9HMSKCVMQXDGQDY756NW46M: '/gb-demo/ferries/valldemossa.webp',
  asset_01M9HMSKCVMQXDGQDY756NW46N: '/gb-demo/ferries/tramuntana.webp',
  asset_01M9HMSKCVMQXDGQDY756NW46Q: '/gb-demo/ferries/mahon.webp',
  asset_01M9HMSKCVMQXDGQDY756NW46R: '/gb-demo/ferries/macarelleta.webp',
}

export function clientAssetSrc(source: DataSource, projectId: string | null, assetId: string): string | null {
  if (source === 'api') return projectId ? endpoints.asset(projectId, assetId) : null
  return DEMO_ASSET_IMAGES[assetId] ?? null
}
