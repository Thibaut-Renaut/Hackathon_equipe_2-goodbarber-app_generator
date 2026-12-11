/**
 * Scénario du mode Exemples (P10G).
 * - `photos` (défaut) : variante propre au front de l'exemple « Hôtel Les Jardins du Golfe », avec des photos de
 *   Corse pour l'accueil et les rubriques (data/demo-photos/*.json, validés par tools/validate_kit.py ;
 *   images dans public/gb-demo/, sources et licences dans son README). Seuls asset_inventory,
 *   content_package et app_blueprint changent ; les identifiants et les références d'artefact sont les mêmes.
 * - `original` : les exemples de schemas/examples/valid, tels quels (utilisés par les tests existants).
 * Choix : `?examples=original` ou `?examples=photos` dans l'adresse (retenu dans le navigateur).
 */
import { fixtures, type Fixtures } from '../fixtures'
import type { AppBlueprint, AssetInventory, ContentPackage } from '../types/generated'
import photosBlueprint from './demo-photos/app-blueprint.json'
import photosInventory from './demo-photos/asset-inventory.json'
import photosContent from './demo-photos/content-package.json'

export type ExampleScenarioId = 'photos' | 'original' | 'corsica-ferries-final'

export const EXAMPLE_SCENARIO_STORAGE_KEY = 'studio.exampleScenario'

function readInitial(): ExampleScenarioId {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('examples')
    if (fromUrl === 'photos' || fromUrl === 'original') {
      window.localStorage.setItem(EXAMPLE_SCENARIO_STORAGE_KEY, fromUrl)
      return fromUrl
    }
    const stored = window.localStorage.getItem(EXAMPLE_SCENARIO_STORAGE_KEY)
    return stored === 'original' || stored === 'photos' ? stored : 'corsica-ferries-final'
  } catch {
    return 'corsica-ferries-final'
  }
}

/** Scénario courant (lu une fois au chargement ; les tests le fixent). */
export const EXAMPLE_SCENARIO: { current: ExampleScenarioId } = { current: readInitial() }

const PHOTOS: Fixtures = {
  ...fixtures,
  // JSON validé par les schémas (validate_kit) ; le type TypeScript n'est pas inféré d'un JSON
  appBlueprint: photosBlueprint as unknown as AppBlueprint,
  assetInventory: photosInventory as unknown as AssetInventory,
  contentPackage: photosContent as unknown as ContentPackage,
}

/** Données d'exemple du scénario courant. */
export function exampleFixtures(): Fixtures {
  return EXAMPLE_SCENARIO.current === 'original' ? fixtures : PHOTOS
}
