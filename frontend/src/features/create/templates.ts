/**
 * Modèles d'app de la page « Create » de GoodBarber (relevé du 2026-12-10, frontend/docs/CREATE_PAGE_REFERENCE.md ;
 * libellés et descriptions recopiés mot pour mot de la version française https://fr.goodbarber.com/create/templates/, relevé du 2026-12-11).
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
  /** Filtre « Contenu » (`data-type="classic"`) ou « eCommerce » (`data-type="shop"`). */
  category: Exclude<TemplateFilter, 'all'>
}

export const TEMPLATE_FILTERS: { id: TemplateFilter; label: string }[] = [
  { id: 'all', label: 'Tous' },
  { id: 'content', label: 'Contenu' },
  { id: 'ecommerce', label: 'eCommerce' },
]

/** Ordre de ce tableau = ordre « fixe » (`?order=fixed`) ; la page de référence mélange les cartes à chaque chargement. */
export const APP_TEMPLATES: AppTemplate[] = [
  { id: '176', title: 'Évènements', category: 'content', description: 'Faites la promotion de vos évènements en diffusants vos agendas dans une app.' },
  { id: '197', title: 'Cours en ligne', category: 'content', description: 'Vos cours et formations, directement dans le téléphone de vos étudiants.' },
  { id: '160', title: "Communication d'entreprise", category: 'content', description: 'Fluidifiez la communication à l’intérieur de votre entreprise.' },
  { id: '164', title: 'Radio', category: 'content', description: 'Permettez à vos auditeurs d’écouter votre station en direct sur leur téléphone.' },
  { id: '203', title: 'Créateurs de contenu', category: 'content', description: 'Unifiez votre présence en ligne et regroupez tous vos contenus dans une app.' },
  { id: '168', title: 'Religion', category: 'content', description: 'Rassemblez votre communauté grâce à une app.' },
  { id: '167', title: 'École', category: 'content', description: 'Donnez toutes les informations sur votre école et facilitez la communication grâce à une app.' },
  { id: '165', title: 'Guide touristique', category: 'content', description: 'Fournissez des informations sur les attractions locales, les événements et les restaurants.' },
  { id: '204', title: 'Prise de RDV', category: 'content', description: 'Gérez vos prises de rendez-vous et permettez à vos clients de réserver des services directement depuis leur téléphone.' },
  { id: '201', title: 'Épicerie', category: 'ecommerce', description: 'Permettez à vos clients de commander leurs courses en ligne et de récupérer leurs achats en magasin.' },
  { id: '171', title: 'Association à but non lucratif', category: 'content', description: 'Créez une application pour promouvoir et faire vivre votre association.' },
  { id: '178', title: 'Services', category: 'content', description: 'Créez une application pour promouvoir les services de votre entreprise.' },
  { id: '198', title: 'eCommerce', category: 'ecommerce', description: 'Créez une application pour votre boutique en ligne et vendez vos produits.' },
  { id: '162', title: 'Journal', category: 'content', description: 'Diffusez votre journal dans une app.' },
  { id: '205', title: 'Chatbot', category: 'content', description: 'Créez une app avec un chatbot IA intégré qui répond aux questions à partir de vos propres contenus.' },
  { id: '200', title: 'Restaurant', category: 'ecommerce', description: 'Diffusez la carte de votre restaurant et permettez à vos clients de commander des plats à emporter.' },
  { id: '202', title: 'Commerce Local', category: 'ecommerce', description: 'Permettez à vos clients de commander en ligne et de récupérer leurs achats en magasin.' },
  { id: '195', title: 'Autre eCommerce', category: 'ecommerce', description: "Une boutique prête à l'emploi pour tout ce que vous vendez." },
  { id: '177', title: 'Autre contenu', category: 'content', description: "Une app prête à l'emploi pour tout ce que vous publiez." },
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

/** Destination du bouton « Suivant » : la vraie page de création GoodBarber (le parcours n'est pas reproduit au-delà). */
export const GOODBARBER_CREATE_URL = 'https://fr.goodbarber.com/create/'
