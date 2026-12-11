/**
 * Assemblage en direct de /generate (P10F) : ce que le téléphone et ses abords montrent, en fonctions pures (testées).
 *
 * Toutes les données viennent des événements reçus et des artefacts annoncés (`artifact_created`) :
 * - sources : `source_discovered` (domaine), complétées par le `source_registry` annoncé (type) ; rejetées exclues ;
 * - charte : `brand_design.mobile_theme` (couleurs, polices), puis le thème du blueprint quand il est annoncé ;
 * - logo : `brand_design.logos.primary_logo_ref` → asset de l'`asset_inventory` (texte alternatif de l'inventaire) ;
 * - phrase d'accueil : `app_blueprint.home.headline` et son origine ; rubriques : `app_blueprint.navigation` ;
 * - images (P10G) : celles que le BlueprintPhone montre sur l'accueil (`home.hero_asset_ref`, puis la première image
 *   de chaque contenu de la rubrique d'accueil), résolues comme lui (`resolveBlueprint`), réutilisables et chargées ;
 * - opérations GoodBarber : `sync_operation` vérifiées (même compte que la ligne secondaire).
 * Une donnée absente = élément non affiché (jamais de valeur inventée ni d'emplacement vide).
 */
import { NON_PUBLISHABLE_REUSE, type InventoryAsset, type ResolvedApp, type ResolvedAsset } from '../blueprint/resolve'
import { resolveTheme, type BlueprintTheme, type ResolvedTheme } from '../blueprint/theme'
import { isHexColor } from '../blueprint/contrast'
import type { LiveSource } from '../run/derive'
import type { AppBlueprint, AssetInventory, BrandDesign, SourceRegistry } from '../../types/generated'

/* ——— Sources ——— */

const SOURCE_TYPE_LABELS: Record<string, string> = {
  official_website: 'Site web',
  social_profile: 'Réseaux sociaux',
  directory: 'Annuaire',
  press: 'Presse',
  review_platform: 'Avis',
  marketplace: 'Place de marché',
  booking_platform: 'Réservation',
  open_data: 'Données ouvertes',
  public_registry: 'Registre public',
  partner: 'Partenaire',
}

/** Libellé français d'un type de source du registre (null pour « other » ou un type inconnu). */
export function sourceTypeLabel(type: string | undefined): string | null {
  return (type && SOURCE_TYPE_LABELS[type]) || null
}

export interface SourceCard {
  key: string
  /** Domaine sans « www. ». */
  domain: string
  /** Type de source en clair, si connu (pas pour `other`). */
  typeLabel: string | null
}

/** Nombre de cartes de sources visibles à la fois (les plus anciennes s'effacent). */
export const MAX_SOURCE_CARDS = 6

const domainOfUrl = (url: string | undefined): string | null => {
  if (!url) return null
  try {
    return new URL(url).hostname
  } catch {
    return null
  }
}

/**
 * Cartes de sources, dans l'ordre de découverte : domaine (événement, sinon registre, sinon adresse), type du
 * registre quand il est annoncé, sinon celui de l'événement. Sources rejetées (événement ou registre) exclues ;
 * un même domaine n'apparaît qu'une fois. Sans domaine lisible : pas de carte.
 */
export function sourceCards(sources: readonly LiveSource[], registry: SourceRegistry | null): SourceCard[] {
  const fromRegistry = new Map((registry?.sources ?? []).map((source) => [source.source_id, source]))
  const cards: SourceCard[] = []
  const seen = new Set<string>()
  for (const source of sources) {
    const known = source.sourceId ? fromRegistry.get(source.sourceId) : undefined
    if (source.status === 'rejected' || known?.status === 'rejected') continue
    const domain = (source.domain ?? known?.domain ?? domainOfUrl(source.url ?? known?.url))?.replace(/^www\./, '')
    if (!domain || seen.has(domain)) continue
    seen.add(domain)
    const type = known?.source_type ?? source.sourceType
    cards.push({ key: source.key, domain, typeLabel: (type && SOURCE_TYPE_LABELS[type]) || null })
  }
  return cards
}

/** Résumé pour les lecteurs d'écran (les cartes elles-mêmes sont décoratives). */
export function sourcesSummary(count: number): string | null {
  if (count <= 0) return null
  return `${count} ${count === 1 ? 'source trouvée' : 'sources trouvées'}`
}

/* ——— Charte ——— */

export interface Swatch {
  role: 'primary' | 'background' | 'text' | 'accent' | 'secondary'
  value: string
}

const SWATCH_ROLES: Swatch['role'][] = ['primary', 'background', 'text', 'accent', 'secondary']

/** Pastilles de couleurs de la charte (`mobile_theme.colors`) : valeurs hexadécimales valides seulement. */
export function brandSwatches(brand: BrandDesign | null): Swatch[] {
  const colors = brand?.mobile_theme?.colors as Record<string, { value?: string } | undefined> | undefined
  if (!colors) return []
  const swatches: Swatch[] = []
  const seen = new Set<string>()
  for (const role of SWATCH_ROLES) {
    const value = colors[role]?.value
    if (!value || !isHexColor(value) || seen.has(value.toLowerCase())) continue
    seen.add(value.toLowerCase())
    swatches.push({ role, value })
  }
  return swatches
}

/**
 * Thème appliqué au téléphone assemblé : celui du blueprint dès qu'il est annoncé (le même que le BlueprintPhone
 * qui prendra le relais : aucune différence au remplacement), sinon celui de `brand_design.mobile_theme`
 * (mêmes règles de résolution, rôles absents repris d'un rôle présent). Ni l'un ni l'autre : null (squelette neutre).
 */
export function assemblyTheme(brand: BrandDesign | null, blueprint: AppBlueprint | null): ResolvedTheme | null {
  if (blueprint) return resolveTheme(blueprint.theme, brand)
  const mobile = brand?.mobile_theme
  if (!mobile) return null
  const colors: Record<string, string> = {}
  for (const [role, color] of Object.entries(mobile.colors ?? {})) {
    const value = (color as { value?: string } | undefined)?.value
    if (value) colors[role] = value
  }
  if (!colors.primary || !colors.background || !colors.text) return null
  // même forme que `app_blueprint.theme` (copie figée du mobile_theme) ; la référence n'est pas lue par resolveTheme
  const theme: BlueprintTheme = {
    brand_design_ref: '',
    colors,
    fonts: { heading: mobile.fonts.heading.family, body: mobile.fonts.body.family },
    corner_style: mobile.corner_style ?? null,
  }
  return resolveTheme(theme, brand)
}

/* ——— Logo ——— */

export interface AssemblyLogo {
  asset: InventoryAsset
  /** Texte alternatif de l'inventaire (`detection_context.alt`), sinon null. */
  alt: string | null
}

/**
 * Logo affichable : référence du blueprint (`app_identity.logo_asset_ref`, celle que montrera le BlueprintPhone)
 * si annoncé, sinon `brand_design.logos.primary_logo_ref` ; asset présent dans l'inventaire, téléchargé et
 * réutilisable. Sinon null : le nom reste en texte.
 */
export function assemblyLogo(brand: BrandDesign | null, blueprint: AppBlueprint | null, inventory: AssetInventory | null): AssemblyLogo | null {
  const ref = blueprint ? (blueprint.app_identity.logo_asset_ref ?? null) : (brand?.logos?.primary_logo_ref ?? null)
  if (!ref || !inventory) return null
  const asset = inventory.assets.find((item) => item.asset_id === ref)
  if (!asset || asset.download_status !== 'downloaded' || NON_PUBLISHABLE_REUSE.has(asset.reuse_status)) return null
  return { asset, alt: asset.detection_context?.alt?.trim() || null }
}

/* ——— Blueprint : phrase d'accueil et rubriques ——— */

export interface AssemblyHeadline {
  text: string
  /** Entre guillemets : la phrase est reprise telle quelle (`existing`). */
  quoted: boolean
}

export function assemblyHeadline(blueprint: AppBlueprint | null): AssemblyHeadline | null {
  const text = blueprint?.home?.headline?.trim()
  if (!text) return null
  return { text, quoted: blueprint?.home.headline_origin === 'existing' }
}

export interface AssemblySection {
  key: string
  label: string
  iconKeyword: string | null
}

/** Rubriques dans l'ordre de la navigation (sinon l'ordre des rubriques), sans doublon de libellé. */
export function assemblySections(blueprint: AppBlueprint | null): AssemblySection[] {
  if (!blueprint) return []
  const items = [...(blueprint.navigation?.items ?? [])].sort((a, b) => a.order - b.order)
  const raw: AssemblySection[] =
    items.length > 0
      ? items.map((item) => ({ key: `${item.order}-${item.section_ref}`, label: item.label, iconKeyword: item.icon_keyword ?? null }))
      : blueprint.sections.map((section) => ({ key: section.section_id, label: section.title, iconKeyword: null }))
  const seen = new Set<string>()
  return raw.filter((section) => section.label && !seen.has(section.label) && seen.add(section.label))
}

/* ——— Images (P10G) ——— */

/** Vignettes montrées à côté du téléphone, au plus. */
export const MAX_ASSEMBLY_IMAGES = 6

export interface AssemblyImageSlot {
  /** Clé stable (aussi l'identifiant de l'élément partagé vignette → emplacement). */
  key: string
  /** `hero` : image d'en-tête de l'accueil ; `content` : première image d'un contenu de l'accueil ; `section` : première image d'une autre rubrique. */
  slot: 'hero' | 'content' | 'section'
  assetId: string
  /** Texte alternatif de l'inventaire. */
  alt: string | null
}

export interface AssemblyImage extends AssemblyImageSlot {
  /** Adresse servie (route d'assets en mode API, image de démonstration en mode Exemples). */
  src: string
}

/**
 * Images de l'app, dans l'ordre du BlueprintPhone : l'image d'en-tête, la première image de chaque contenu de la
 * rubrique d'accueil (l'image d'en-tête exclue, comme ContentBlock), puis la première image de chaque autre rubrique.
 * Seulement les assets `available` (présents, téléchargés, réutilisables) ; une même image n'est montrée qu'une fois.
 */
export function assemblyImageSlots(app: ResolvedApp | null): AssemblyImageSlot[] {
  if (!app) return []
  const slots: AssemblyImageSlot[] = []
  const seen = new Set<string>()
  const add = (asset: ResolvedAsset | null | undefined, slot: AssemblyImageSlot['slot']) => {
    if (!asset || asset.status !== 'available' || seen.has(asset.ref) || slots.length >= MAX_ASSEMBLY_IMAGES) return
    seen.add(asset.ref)
    slots.push({ key: `${slot}-${asset.ref}`, slot, assetId: asset.asset.asset_id, alt: asset.alt })
  }
  const heroRef = app.home.hero?.ref ?? null
  add(app.home.hero, 'hero')
  for (const content of app.home.homeSection?.contents ?? []) {
    if (content.status !== 'found') continue
    add(content.images.find((image) => image.ref !== heroRef), 'content')
  }
  for (const resolved of app.sections) {
    if (resolved === app.home.homeSection) continue
    const found = resolved.contents.flatMap((content) => (content.status === 'found' ? content.images : []))
    add([...found, ...resolved.images].find((image) => image.status === 'available' && !seen.has(image.ref)), 'section')
  }
  return slots
}

/* ——— Ensemble ——— */

export interface AssemblyData {
  sources: SourceCard[]
  swatches: Swatch[]
  theme: ResolvedTheme | null
  /** Police des titres (nom affiché brièvement avant d'être appliquée). */
  fontName: string | null
  logo: AssemblyLogo | null
  /** Nom dans le header : celui du blueprint, sinon celui saisi (ou le domaine du site). */
  appName: string | null
  headline: AssemblyHeadline | null
  sections: AssemblySection[]
  /** Images chargées, dans l'ordre de l'accueil (une image qui ne charge pas n'en fait pas partie). */
  images: AssemblyImage[]
}

export interface AssemblyInput {
  sources: readonly LiveSource[]
  registry: SourceRegistry | null
  brand: BrandDesign | null
  blueprint: AppBlueprint | null
  inventory: AssetInventory | null
  introName: string | null
  /** Images chargées (voir assemblyImageSlots) ; absent : aucune. */
  images?: AssemblyImage[]
}

export function assemblyData(input: AssemblyInput): AssemblyData {
  const theme = assemblyTheme(input.brand, input.blueprint)
  return {
    sources: sourceCards(input.sources, input.registry),
    swatches: brandSwatches(input.brand),
    theme,
    fontName: theme?.fonts.heading.family?.trim() || null,
    logo: assemblyLogo(input.brand, input.blueprint, input.inventory),
    appName: input.blueprint?.app_identity.name?.trim() || input.introName,
    headline: assemblyHeadline(input.blueprint),
    sections: assemblySections(input.blueprint),
    images: input.images ?? [],
  }
}

/* ——— Révélation progressive ——— */

/**
 * Ce qui est déjà montré. Deux canaux indépendants : les cartes de sources, et le téléphone (charte, police, logo,
 * phrase, rubriques, relais). Chaque canal n'anime qu'un élément à la fois ; avec la phrase qui rejoint l'accueil,
 * jamais plus de 3 éléments en mouvement.
 */
export interface Reveal {
  sources: number
  /** hidden → shown (pastilles près du téléphone) → applied (couleurs dans le téléphone). */
  palette: 'hidden' | 'shown' | 'applied'
  /** hidden → shown (nom de la police) → applied (texte du téléphone dans cette police). */
  font: 'hidden' | 'shown' | 'applied'
  logo: boolean
  /** hidden → big (en grand, à côté du téléphone) → docked (dans l'accueil du téléphone). */
  headline: 'hidden' | 'big' | 'docked'
  sections: number
  /** Vignettes des images à côté du téléphone (P10G). */
  imagesShown: boolean
  /** Images posées dans le téléphone (les premières de `data.images`). */
  imagesPlaced: number
  /** Le BlueprintPhone complet remplace l'écran assemblé. */
  handoff: boolean
}

export const INITIAL_REVEAL: Reveal = { sources: 0, palette: 'hidden', font: 'hidden', logo: false, headline: 'hidden', sections: 0, imagesShown: false, imagesPlaced: 0, handoff: false }

export type RevealStep =
  | { channel: 'sources'; kind: 'source' }
  | { channel: 'phone'; kind: 'palette-shown' | 'palette-applied' | 'font-shown' | 'font-applied' | 'logo' | 'headline-big' | 'section' | 'images-shown' | 'image' | 'handoff'; hold?: boolean }
  | { channel: 'dock'; kind: 'headline-docked' }

export interface RevealGates {
  /** Étape montrée par la scène (0 info … 4 ready ; -1 échec) : le téléphone ne devance pas la phrase. */
  stepIndex: number
  /** Le BlueprintPhone a tout ce qu'il lui faut (blueprint, contenus, inventaire, registre lus). */
  phoneReady: boolean
  /** Toutes les images ont fini de charger (ou d'échouer) : par défaut, vrai. */
  imagesSettled?: boolean
  /**
   * Images arrivées (posées dans le téléphone, ou écartées faute de place visible), dans l'ordre ; absent : toutes.
   * Tant que la dernière image montrée n'est pas arrivée (en vol), la suivante et le relais attendent.
   */
  imagesLanded?: number
}

/** Prochaine étape possible d'un canal (null : rien à montrer pour l'instant). */
export function nextRevealStep(reveal: Reveal, data: AssemblyData, gates: RevealGates, channel: RevealStep['channel']): RevealStep | null {
  if (gates.stepIndex < 0 || reveal.handoff) return null
  if (channel === 'sources') {
    return gates.stepIndex >= 1 && reveal.sources < data.sources.length ? { channel, kind: 'source' } : null
  }
  if (channel === 'dock') {
    return reveal.headline === 'big' ? { channel, kind: 'headline-docked' } : null
  }
  if (gates.stepIndex < 2) return null
  if (reveal.palette === 'hidden' && data.swatches.length > 0 && data.theme) return { channel, kind: 'palette-shown' }
  if (reveal.palette === 'shown') return { channel, kind: 'palette-applied' }
  // sans pastille à montrer, les couleurs du thème s'appliquent directement
  if (reveal.palette === 'hidden' && data.theme) return { channel, kind: 'palette-applied' }
  if (reveal.palette !== 'applied') return null
  if (reveal.font === 'hidden' && data.fontName) return { channel, kind: 'font-shown' }
  if (reveal.font === 'shown') return { channel, kind: 'font-applied' }
  if (!reveal.logo && data.logo) return { channel, kind: 'logo' }
  if (reveal.headline === 'hidden' && data.headline) return { channel, kind: 'headline-big' }
  if (reveal.sections < data.sections.length) return { channel, kind: 'section' }
  // images : après les rubriques, une fois leur chargement terminé ; vignettes, puis chacune rejoint sa place
  if (data.sections.length > 0 && (gates.imagesSettled === false || reveal.imagesPlaced > (gates.imagesLanded ?? reveal.imagesPlaced))) return null
  if (data.images.length > 0 && !reveal.imagesShown) return { channel, kind: 'images-shown' }
  if (reveal.imagesShown && reveal.imagesPlaced < data.images.length) return { channel, kind: 'image', hold: reveal.imagesPlaced === 0 }
  // relais : rubriques et images posées, phrase posée (ou absente), BlueprintPhone prêt
  const headlineDone = !data.headline || reveal.headline === 'docked'
  if (data.sections.length > 0 && reveal.sections >= data.sections.length && headlineDone && gates.phoneReady) return { channel, kind: 'handoff' }
  return null
}

export function applyRevealStep(reveal: Reveal, step: RevealStep): Reveal {
  switch (step.kind) {
    case 'source':
      return { ...reveal, sources: reveal.sources + 1 }
    case 'palette-shown':
      return { ...reveal, palette: 'shown' }
    case 'palette-applied':
      return { ...reveal, palette: 'applied' }
    case 'font-shown':
      return { ...reveal, font: 'shown' }
    case 'font-applied':
      return { ...reveal, font: 'applied' }
    case 'logo':
      return { ...reveal, logo: true }
    case 'headline-big':
      return { ...reveal, headline: 'big' }
    case 'headline-docked':
      return { ...reveal, headline: 'docked' }
    case 'section':
      return { ...reveal, sections: reveal.sections + 1 }
    case 'images-shown':
      return { ...reveal, imagesShown: true }
    case 'image':
      return { ...reveal, imagesPlaced: reveal.imagesPlaced + 1 }
    case 'handoff':
      return { ...reveal, handoff: true }
  }
}

/** Délais d'affichage (ms). Modifiables par les tests (0 = sans attente). */
export const ASSEMBLY_PACING = {
  /** Mode API : simple décalage entre deux éléments d'un même canal (lisibilité, pas de ralentissement du run). */
  liveGapMs: 220,
  /** Mode Exemples : rythme plus posé, comme la file de phrases de P10E. */
  demoGapMs: 520,
  /** Pastilles visibles avant de glisser dans le téléphone. */
  paletteHoldMs: 900,
  /** Nom de la police visible avant d'être appliqué. */
  fontHoldMs: 1100,
  /** Phrase d'accueil en grand avant de rejoindre le téléphone. */
  headlineHoldMs: 2600,
  /** Vignettes des images visibles avant de rejoindre le téléphone (P10G). */
  imagesHoldMs: 900,
  /** Écran assemblé complet (phrase posée) visible avant le fondu vers le BlueprintPhone. */
  handoffHoldMs: 900,
}

/** Attente avant une étape : décalage du canal, ou durée de maintien de ce qui est montré. */
export function stepDelay(step: RevealStep, gapMs: number): number {
  switch (step.kind) {
    case 'palette-applied':
      return Math.max(gapMs, ASSEMBLY_PACING.paletteHoldMs)
    case 'font-applied':
      return Math.max(gapMs, ASSEMBLY_PACING.fontHoldMs)
    case 'headline-docked':
      return ASSEMBLY_PACING.headlineHoldMs
    case 'image':
      // la première image attend que les vignettes aient été vues ; les suivantes suivent le rythme du canal
      return step.hold ? Math.max(gapMs, ASSEMBLY_PACING.imagesHoldMs) : gapMs
    case 'handoff':
      return Math.max(gapMs, ASSEMBLY_PACING.handoffHoldMs)
    default:
      return gapMs
  }
}

/** Texte du résumé pour les lecteurs d'écran, une fois la charte appliquée. */
export function themeSummary(reveal: Reveal): string | null {
  if (reveal.palette !== 'applied') return null
  return reveal.font === 'applied' ? 'Couleurs et police appliquées' : 'Couleurs appliquées'
}
