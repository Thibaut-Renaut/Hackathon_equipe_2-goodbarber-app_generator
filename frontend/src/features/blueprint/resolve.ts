/**
 * Assemblage de ce que le téléphone affiche (fonctions pures, testées) :
 * blueprint (structure) + content-package (cnt_*) + asset-inventory (asset_*) + registre des sources (open data).
 *
 * Règles :
 * - une référence introuvable n'est jamais inventée : elle reste visible comme « manquante » et devient un problème ;
 * - un asset dont le `reuse_status` ne permet pas la publication n'est jamais affiché en clair ;
 * - l'origine de chaque contenu (`ContentOrigin`) est conservée.
 */
import type { AppBlueprint, AssetInventory, ContentOrigin, ContentPackage, ReuseStatus, SourceRegistry } from '../../types/generated'
import { ProblemList, type AppProblem } from './problems'
import { SECTION_SPECS, sectionLayout, type BlueprintSection, type SectionLayout, type SectionSpec } from './sectionSpecs'

export type ContentItem = ContentPackage['items'][number]
export type InventoryAsset = AssetInventory['assets'][number]

/** `reuse_status` qui interdisent la publication sans validation : l'image n'est pas montrée. */
export const NON_PUBLISHABLE_REUSE: ReadonlySet<ReuseStatus> = new Set(['unknown', 'restricted', 'not_reusable'])

export type ResolvedAsset =
  | { ref: string; status: 'missing' }
  | { ref: string; status: 'blocked'; reuseStatus: ReuseStatus; alt: string | null; asset: InventoryAsset }
  | { ref: string; status: 'not_downloaded'; alt: string | null; asset: InventoryAsset }
  | { ref: string; status: 'available'; alt: string | null; asset: InventoryAsset }

export type ResolvedContent =
  | { ref: string; status: 'missing' }
  | { ref: string; status: 'found'; item: ContentItem; origin: ContentOrigin; images: ResolvedAsset[] }

export interface OpenDataSourceInfo {
  sourceId: string
  /** null : source absente du registre. */
  displayName: string | null
  url: string | null
  domain: string | null
}

export interface ResolvedSection {
  section: BlueprintSection
  spec: SectionSpec
  layout: SectionLayout
  /** Type sans rendu dédié : rendu générique, signalé. */
  fallback: boolean
  contents: ResolvedContent[]
  /** Images de la rubrique (`asset_refs`). */
  images: ResolvedAsset[]
  containsGenerated: boolean
  openDataSource: OpenDataSourceInfo | null
}

export interface ResolvedNavItem {
  label: string
  sectionId: string
  order: number
  iconKeyword: string | null
  /** La rubrique visée existe dans le blueprint. */
  exists: boolean
}

export type NavigationPattern = AppBlueprint['navigation']['pattern']

export type ResolvedCta =
  | { kind: 'section'; label: string; sectionId: string; exists: boolean }
  | { kind: 'url'; label: string; url: string }

export interface ResolvedHome {
  hero: ResolvedAsset | null
  headline: string
  headlineOrigin: ContentOrigin | null
  subheadline: string | null
  highlights: Array<{ sectionId: string; section: ResolvedSection | null }>
  cta: ResolvedCta | null
  /** Rubrique de type `home` (contenus d'accueil, justification), si le blueprint en a une. */
  homeSection: ResolvedSection | null
}

export interface ResolvedApp {
  identity: {
    name: string
    shortDescription: string
    language: string
    logo: ResolvedAsset | null
    icon: ResolvedAsset | null
  }
  /** Rubriques triées par priorité. */
  sections: ResolvedSection[]
  sectionsById: Map<string, ResolvedSection>
  navigation: {
    declaredPattern: NavigationPattern
    /** Motif utilisé : `unknown` est rendu comme `tab_bar` (signalé). */
    pattern: Exclude<NavigationPattern, 'unknown'>
    items: ResolvedNavItem[]
  }
  home: ResolvedHome
  problems: AppProblem[]
}

export interface ResolveInput {
  blueprint: AppBlueprint
  /** null : content-package non disponible (toutes les références de contenu restent manquantes). */
  contentPackage: ContentPackage | null
  /** null : inventaire non disponible. */
  assetInventory: AssetInventory | null
  sourceRegistry?: SourceRegistry | null
}

class Resolver {
  readonly problems = new ProblemList()
  private readonly contents: Map<string, ContentItem>
  private readonly assets: Map<string, InventoryAsset>
  private readonly input: ResolveInput

  constructor(input: ResolveInput) {
    this.input = input
    this.contents = new Map((input.contentPackage?.items ?? []).map((item) => [item.content_id, item]))
    this.assets = new Map((input.assetInventory?.assets ?? []).map((asset) => [asset.asset_id, asset]))
    if (!input.contentPackage) {
      this.problems.add({ code: 'content_package_unavailable', severity: 'error', message: 'Content-package non disponible : les contenus des rubriques ne peuvent pas être affichés.' })
    }
    if (!input.assetInventory) {
      this.problems.add({ code: 'asset_inventory_unavailable', severity: 'warning', message: 'Inventaire des assets non disponible : les images restent des emplacements neutres.' })
    }
  }

  asset(ref: string, sectionId?: string): ResolvedAsset {
    const asset = this.assets.get(ref)
    if (!asset) {
      // inventaire absent : déjà signalé une fois, pas de problème par référence
      if (this.input.assetInventory) this.problems.add({ code: 'missing_asset', severity: 'error', ref, sectionId, message: `Asset introuvable dans l’inventaire : ${ref}.` })
      return { ref, status: 'missing' }
    }
    const alt = asset.detection_context?.alt?.trim() || null
    if (NON_PUBLISHABLE_REUSE.has(asset.reuse_status)) {
      this.problems.add({ code: 'asset_not_reusable', severity: 'warning', ref, sectionId, message: `Image ${ref} non réutilisable sans validation (reuse_status : ${asset.reuse_status}).` })
      return { ref, status: 'blocked', reuseStatus: asset.reuse_status, alt, asset }
    }
    if (asset.download_status !== 'downloaded') {
      this.problems.add({ code: 'asset_not_downloaded', severity: 'info', ref, sectionId, message: `Image ${ref} non téléchargée (${asset.download_status}) : emplacement neutre.` })
      return { ref, status: 'not_downloaded', alt, asset }
    }
    return { ref, status: 'available', alt, asset }
  }

  optionalAsset(ref: string | null | undefined, sectionId?: string): ResolvedAsset | null {
    return ref ? this.asset(ref, sectionId) : null
  }

  content(ref: string, sectionId: string): ResolvedContent {
    const item = this.contents.get(ref)
    if (!item) {
      if (this.input.contentPackage) this.problems.add({ code: 'missing_content', severity: 'error', ref, sectionId, message: `Contenu introuvable dans le content-package : ${ref}.` })
      return { ref, status: 'missing' }
    }
    if (item.status === 'rejected' || item.status === 'outdated') {
      this.problems.add({
        code: 'content_not_ready',
        severity: 'warning',
        ref,
        sectionId,
        message: `Contenu ${ref} ${item.status === 'rejected' ? 'rejeté' : 'périmé'} mais référencé par la rubrique.`,
      })
    }
    return { ref, status: 'found', item, origin: item.origin_type, images: (item.asset_refs ?? []).map((assetRef) => this.asset(assetRef, sectionId)) }
  }

  openDataSource(section: BlueprintSection): OpenDataSourceInfo | null {
    const sourceId = section.data_source.open_data_source_ref
    if (!sourceId) return null
    const registry = this.input.sourceRegistry
    const source = registry?.sources.find((candidate) => candidate.source_id === sourceId)
    if (registry && !source) {
      this.problems.add({ code: 'open_data_source_missing', severity: 'warning', ref: sourceId, sectionId: section.section_id, message: `Source open data ${sourceId} absente du registre des sources.` })
    }
    return { sourceId, displayName: source?.display_name ?? null, url: source?.url ?? null, domain: source?.domain ?? null }
  }

  section(section: BlueprintSection): ResolvedSection {
    const spec = SECTION_SPECS[section.section_type]
    const { layout, fallback } = sectionLayout(section)
    if (fallback) {
      this.problems.add({
        code: 'fallback_renderer',
        severity: 'info',
        ref: section.section_type,
        sectionId: section.section_id,
        message: `Rubrique « ${section.title} » (type ${section.section_type}) : pas de rendu dédié, affichée comme page de détail.`,
      })
    }
    const contents = section.content_refs.map((ref) => this.content(ref, section.section_id))
    return {
      section,
      spec,
      layout,
      fallback,
      contents,
      images: (section.asset_refs ?? []).map((ref) => this.asset(ref, section.section_id)),
      // la mention vient du blueprint ; un contenu généré trouvé dans la rubrique la déclenche aussi
      containsGenerated:
        section.contains_generated_content === true || contents.some((content) => content.status === 'found' && content.origin === 'generated_proposal'),
      openDataSource: spec.openData || section.data_source.kind === 'open_data' ? this.openDataSource(section) : null,
    }
  }
}

const URL_PATTERN = /^https?:\/\//i

export function resolveBlueprint(input: ResolveInput): ResolvedApp {
  const { blueprint } = input
  const resolver = new Resolver(input)
  const problems = resolver.problems

  const sections = [...blueprint.sections].sort((a, b) => a.priority - b.priority).map((section) => resolver.section(section))
  const sectionsById = new Map(sections.map((resolved) => [resolved.section.section_id, resolved]))

  const declaredPattern = blueprint.navigation.pattern
  if (declaredPattern === 'unknown') {
    problems.add({ code: 'unknown_navigation_pattern', severity: 'info', ref: 'navigation.pattern', message: 'Motif de navigation « unknown » : aperçu en barre d’onglets.' })
  }
  const items: ResolvedNavItem[] = [...blueprint.navigation.items]
    .sort((a, b) => a.order - b.order)
    .map((item) => {
      const exists = sectionsById.has(item.section_ref)
      if (!exists) problems.add({ code: 'missing_section', severity: 'error', ref: item.section_ref, message: `Entrée de navigation « ${item.label} » : rubrique ${item.section_ref} absente du blueprint.` })
      return { label: item.label, sectionId: item.section_ref, order: item.order, iconKeyword: item.icon_keyword ?? null, exists }
    })

  const home = blueprint.home
  const highlights = home.highlight_section_refs.map((sectionId) => {
    const section = sectionsById.get(sectionId) ?? null
    if (!section) problems.add({ code: 'missing_section', severity: 'error', ref: sectionId, message: `Rubrique mise en avant à l’accueil absente du blueprint : ${sectionId}.` })
    return { sectionId, section }
  })

  let cta: ResolvedCta | null = null
  if (home.primary_cta) {
    const { label, target } = home.primary_cta
    if (URL_PATTERN.test(target)) cta = { kind: 'url', label, url: target }
    else {
      const exists = sectionsById.has(target)
      if (!exists) problems.add({ code: 'cta_target_missing', severity: 'error', ref: target, message: `Bouton d’accueil « ${label} » : cible ${target} introuvable.` })
      cta = { kind: 'section', label, sectionId: target, exists }
    }
  }

  const identity = blueprint.app_identity
  return {
    identity: {
      name: identity.name,
      shortDescription: identity.short_description,
      language: identity.language,
      logo: resolver.optionalAsset(identity.logo_asset_ref),
      icon: resolver.optionalAsset(identity.icon_asset_ref),
    },
    sections,
    sectionsById,
    navigation: { declaredPattern, pattern: declaredPattern === 'unknown' ? 'tab_bar' : declaredPattern, items },
    home: {
      hero: resolver.optionalAsset(home.hero_asset_ref),
      headline: home.headline,
      headlineOrigin: home.headline_origin ?? null,
      subheadline: home.subheadline ?? null,
      highlights,
      cta,
      homeSection: sections.find((resolved) => resolved.section.section_type === 'home') ?? null,
    },
    problems: problems.toArray(),
  }
}

/**
 * Asset de police correspondant à une famille (essai A3). Le schéma ne relie pas `theme.fonts` à un asset :
 * on cherche un asset `font` téléchargé et publiable dont le nom de fichier, le texte alternatif ou une
 * étiquette correspond à la famille (comparaison sans casse, espaces ni tirets). Aucun résultat : null.
 */
export function findFontAsset(family: string, inventory: AssetInventory | null | undefined): InventoryAsset | null {
  const norm = (value: string) => value.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]/g, '')
  const target = norm(family)
  if (!target || !inventory) return null
  return (
    inventory.assets.find((asset) => {
      if (asset.asset_type !== 'font' || asset.download_status !== 'downloaded' || NON_PUBLISHABLE_REUSE.has(asset.reuse_status)) return false
      const names = [asset.detection_context?.filename, asset.detection_context?.alt, ...(asset.semantic_labels ?? []).map((label) => label.label)]
      return names.some((name) => typeof name === 'string' && norm(name).startsWith(target))
    }) ?? null
  )
}
