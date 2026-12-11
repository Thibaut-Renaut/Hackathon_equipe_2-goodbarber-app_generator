/**
 * Modèles d'app de la page « Create » de GoodBarber (relevé du 2026-12-10, frontend/docs/CREATE_PAGE_REFERENCE.md).
 * Reproduction autorisée par l'équipe GoodBarber pour le hackathon. Les images sont servies localement depuis
 * public/gb-create/ (rien n'est chargé depuis le CDN de GoodBarber à l'affichage).
 */

export type TemplateFilter = 'all' | 'content' | 'ecommerce'

export interface AppTemplate {
  /** `data-id` de la carte sur la page de référence (nom des fichiers d'images). */
  id: string
  title: string
  /** Texte de l'info-bulle. */
  description: string
  /** Filtre « Content » (`data-type="classic"`) ou « eCommerce » (`data-type="shop"`). */
  category: Exclude<TemplateFilter, 'all'>
}

export const TEMPLATE_FILTERS: { id: TemplateFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'content', label: 'Content' },
  { id: 'ecommerce', label: 'eCommerce' },
]

/** Ordre de ce tableau = ordre « fixe » (`?order=fixed`) ; la page de référence mélange les cartes à chaque chargement. */
export const APP_TEMPLATES: AppTemplate[] = [
  { id: '176', title: 'Events', category: 'content', description: 'Promote your events by distributing your agendas in an app.' },
  { id: '197', title: 'Online Courses', category: 'content', description: "Your courses and training, directly into your students' phones." },
  { id: '160', title: 'Internal Communication', category: 'content', description: 'Streamline communication within your company.' },
  { id: '164', title: 'Radio Station', category: 'content', description: 'Let your audience listen to your station live on their phones.' },
  { id: '203', title: 'Content Creator', category: 'content', description: 'Unify your online presence and bring all your content together in one app.' },
  { id: '168', title: 'Faith', category: 'content', description: 'Bring your community together with an app.' },
  { id: '167', title: 'School', category: 'content', description: 'Get all the information you need about your school and ease communication with an app.' },
  { id: '165', title: 'Tourism', category: 'content', description: 'Provide information on local destinations, events and restaurants.' },
  { id: '204', title: 'Bookings', category: 'content', description: 'Manage your scheduling and let your customers book services directly from their phone.' },
  { id: '201', title: 'Grocery', category: 'ecommerce', description: 'Let your customers order their groceries online and then pick them up in-store.' },
  { id: '171', title: 'Non-profit', category: 'content', description: 'Create an application to promote and support your non-profit organization.' },
  { id: '178', title: 'Services', category: 'content', description: "Create an application to promote your company's offerings." },
  { id: '198', title: 'eCommerce', category: 'ecommerce', description: 'Create an app for your online store and sell your products.' },
  { id: '162', title: 'Newspaper', category: 'content', description: 'Distribute your newspaper in an app.' },
  { id: '205', title: 'Chatbot', category: 'content', description: 'Create an app with a built-in AI chatbot that answers questions using your own content.' },
  { id: '200', title: 'Restaurant', category: 'ecommerce', description: "Publish your restaurant's menu and let your customers order takeaway meals." },
  { id: '202', title: 'Local delivery + pickup', category: 'ecommerce', description: 'Let your customers order online and collect their purchases in-store.' },
  { id: '195', title: 'Other Shop', category: 'ecommerce', description: 'A ready-made shop for whatever you sell.' },
  { id: '177', title: 'Other Content', category: 'content', description: 'A ready-made app for whatever you publish.' },
]

/** Chemins des ressources locales d'un modèle (public/gb-create/). */
export const templateAssets = (id: string) => ({
  icon: `/gb-create/icons/${id}.svg`,
  png: `/gb-create/cards/${id}.png`,
  webp1x: `/gb-create/cards/${id}@1x.webp`,
  webp2x: `/gb-create/cards/${id}@2x.webp`,
  /** Capture de l'aperçu GoodBarber du modèle (remplace l'iframe de la page de référence). */
  preview: `/gb-create/previews/${id}.webp`,
})

export function matchesFilter(template: AppTemplate, filter: TemplateFilter): boolean {
  return filter === 'all' || template.category === filter
}

/** Mélange de Fisher-Yates (comme la page de référence, qui change l'ordre à chaque chargement). */
export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

/** Destination du bouton « Next » : la vraie page de création GoodBarber (le parcours n'est pas reproduit au-delà). */
export const GOODBARBER_CREATE_URL = 'https://www.goodbarber.com/create/'
