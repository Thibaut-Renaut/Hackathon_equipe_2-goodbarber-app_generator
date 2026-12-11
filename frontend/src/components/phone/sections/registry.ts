import type { ComponentType } from 'react'
import type { SectionLayout } from '../../../features/blueprint/sectionSpecs'
import { Calendar, Cards, Carousel, DetailPage, Form, Grid, List, Places, Webview, type LayoutProps } from './layouts'

/**
 * Rendus génériques, exhaustifs sur `layout_hint` (hors `unknown`). Avec SECTION_SPECS
 * (features/blueprint/sectionSpecs.ts), ils forment le registre : chaque `SectionType` a une mise en page
 * par défaut et un rendu de contenus (générique ou spécifique).
 */
export const SECTION_LAYOUTS: Record<SectionLayout, ComponentType<LayoutProps>> = {
  list: List,
  cards: Cards,
  grid: Grid,
  carousel: Carousel,
  map: Places,
  calendar: Calendar,
  detail_page: DetailPage,
  form: Form,
  webview: Webview,
}
