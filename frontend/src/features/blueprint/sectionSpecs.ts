/**
 * Registre des rendus de rubriques, côté données : pour chaque `SectionType`, la mise en page par défaut
 * (quand `layout_hint` est absent ou `unknown`) et le rendu des contenus.
 * `Record<SectionType, …>` : TypeScript échoue si une valeur de l'énumération n'a pas d'entrée
 * (même principe que ORIGIN_META) ; src/test/sectionRegistry.test.ts compare en plus avec le schéma.
 *
 * Aucun nom de composant GoodBarber ici : le blueprint en est indépendant.
 */
import type { AppBlueprint, SectionType } from '../../types/generated'

export type BlueprintSection = AppBlueprint['sections'][number]

/** Mises en page génériques (valeurs de `layout_hint`, hors `unknown`). */
export type SectionLayout = Exclude<NonNullable<BlueprintSection['layout_hint']>, 'unknown'>

/** Rendus de contenus : générique, ou spécifique quand il apporte de la clarté. */
export type ItemRenderer = 'generic' | 'opening_hours' | 'contact' | 'offer' | 'faq' | 'testimonial' | 'social_links'

export interface SectionSpec {
  label: string
  defaultLayout: SectionLayout
  item: ItemRenderer
  /** Affiche la source open data de la rubrique (mention obligatoire). */
  openData?: boolean
  /** Type sans rendu dédié : rendu générique `detail_page`, signalé dans la liste de problèmes. */
  fallback?: boolean
}

export const SECTION_SPECS: Record<SectionType, SectionSpec> = {
  home: { label: 'Accueil', defaultLayout: 'cards', item: 'generic' },
  about: { label: 'À propos', defaultLayout: 'detail_page', item: 'generic' },
  news: { label: 'Actualités', defaultLayout: 'list', item: 'generic' },
  events: { label: 'Agenda', defaultLayout: 'calendar', item: 'generic' },
  products: { label: 'Produits', defaultLayout: 'cards', item: 'offer' },
  services: { label: 'Services', defaultLayout: 'list', item: 'offer' },
  menu: { label: 'Menu', defaultLayout: 'list', item: 'offer' },
  rooms_accommodation: { label: 'Hébergement', defaultLayout: 'cards', item: 'offer' },
  gallery: { label: 'Galerie', defaultLayout: 'grid', item: 'generic' },
  videos: { label: 'Vidéos', defaultLayout: 'list', item: 'generic' },
  map_locations: { label: 'Lieux', defaultLayout: 'map', item: 'generic' },
  contact: { label: 'Contact', defaultLayout: 'detail_page', item: 'contact' },
  opening_hours: { label: 'Horaires', defaultLayout: 'detail_page', item: 'opening_hours' },
  team: { label: 'Équipe', defaultLayout: 'grid', item: 'generic' },
  testimonials: { label: 'Témoignages', defaultLayout: 'carousel', item: 'testimonial' },
  faq: { label: 'Questions fréquentes', defaultLayout: 'list', item: 'faq' },
  booking: { label: 'Réservation', defaultLayout: 'form', item: 'generic' },
  external_link: { label: 'Lien externe', defaultLayout: 'webview', item: 'generic' },
  social_links: { label: 'Réseaux sociaux', defaultLayout: 'list', item: 'social_links' },
  open_data_discovery: { label: 'Découverte (open data)', defaultLayout: 'map', item: 'generic', openData: true },
  form: { label: 'Formulaire', defaultLayout: 'form', item: 'generic' },
  custom_page: { label: 'Page libre', defaultLayout: 'detail_page', item: 'generic' },
  other: { label: 'Autre', defaultLayout: 'detail_page', item: 'generic', fallback: true },
}

export const SECTION_TYPES = Object.keys(SECTION_SPECS) as SectionType[]

/** Libellés des mises en page (affichés dans « Pourquoi cette rubrique ? »). */
export const LAYOUT_LABELS: Record<SectionLayout, string> = {
  list: 'liste',
  cards: 'cartes',
  grid: 'grille',
  carousel: 'carrousel',
  map: 'lieux',
  calendar: 'agenda',
  detail_page: 'page de détail',
  form: 'formulaire',
  webview: 'page web',
}

/** Mise en page effective : `layout_hint` d'abord, sinon celle du type ; repli `detail_page` pour un type sans rendu. */
export function sectionLayout(section: BlueprintSection): { layout: SectionLayout; fallback: boolean } {
  const spec = SECTION_SPECS[section.section_type]
  if (!spec || spec.fallback) return { layout: 'detail_page', fallback: true }
  const hint = section.layout_hint
  return { layout: hint && hint !== 'unknown' ? hint : spec.defaultLayout, fallback: false }
}
