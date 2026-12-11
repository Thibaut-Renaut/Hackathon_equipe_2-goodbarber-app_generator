/**
 * Captures des aperçus GoodBarber montrées par le cylindre du formulaire (P10F-P10G), dans l'ordre fixe de
 * templates.ts. Liste recopiée ici (identifiants seulement) pour ne pas partager templates.ts avec la page / :
 * son découpage en chunks reste inchangé. Un test vérifie que les deux listes concordent.
 */
export const SHOWCASE_IDS = ['176', '197', '160', '164', '203', '168', '167', '165', '204', '201', '171', '178', '198', '162', '205', '200', '202', '195', '177'] as const

export const showcaseShot = (id: string) => `/gb-create/previews/${id}.webp`
